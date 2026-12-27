"""Rule baseline for observable side/front 2D movement labels.

Thresholds are development heuristics; only held-out human annotations can establish validity.
Existing web thresholds are reused where applicable; bicep curl and view-specific cues are new.
"""
from math import acos, degrees, hypot
from statistics import median
from ai.form_trainer.prepare import LABELS

EXERCISES=tuple(LABELS)
LABEL_KEYS=tuple((exercise,view,label) for exercise,views in LABELS.items() for view,labels in views.items() for label in sorted(labels))
THRESHOLDS={"squat":(100,155),"pushup":(105,150),"bicep_curl":(65,150)}


def point(frame,index):
    x,y,confidence=frame["joints"][index]
    return (x,y) if x is not None and y is not None and confidence>=.35 else None


def angle(a,b,c):
    if any(p is None for p in (a,b,c)):return None
    ax,ay=a[0]-b[0],a[1]-b[1];cx,cy=c[0]-b[0],c[1]-b[1]
    magnitude=hypot(ax,ay)*hypot(cx,cy)
    return degrees(acos(max(-1,min(1,(ax*cx+ay*cy)/magnitude)))) if magnitude>1e-5 else None


def joint_angle(frame,exercise):
    left,right=((11,13,15),(12,14,16)) if exercise=="squat" else ((5,7,9),(6,8,10))
    options=[]
    for side in (left,right):
        result=angle(*(point(frame,i) for i in side))
        if result is not None:options.append((min(frame["joints"][i][2] for i in side),result))
    return max(options)[1] if options else None


def count_reps(frames,exercise):
    low,high=THRESHOLDS[exercise]
    phase="waiting";samples=[];stable=0;last=None;count=0;departure=None;partial=False
    for frame in frames:
        a=joint_angle(frame,exercise)
        if a is None:continue
        time=frame["ms"]
        if last is not None and time-last>900:phase="waiting";samples=[];stable=0;departure=None
        last=time;samples=(samples+[a])[-3:]
        value=median(samples)
        home=value>=high;target=value<=low
        expected=home if phase in ("waiting","target") else target if phase=="moving" else False
        stable=stable+1 if expected else 0
        if phase=="waiting" and stable>=2:phase="ready";stable=0
        elif phase=="ready" and value<=high-15:phase="moving";departure=time
        elif phase=="moving" and stable>=2:phase="target";stable=0
        elif phase=="moving" and home:partial=True;phase="ready";stable=0
        elif phase=="target" and stable>=2:
            if departure is not None and 350<=time-departure<=30000:count+=1
            phase="ready";stable=0
    return count,partial


def deviations(row):
    exercise,view=row["exercise"],row["camera_angle"]
    flags=set();reps,partial=count_reps(row["frames"],exercise)
    if partial:
        flags.add("incomplete_depth" if exercise=="squat" else "incomplete_range")
    # Require several frames of an observable deviation to limit transient noise.
    evidence={}
    def mark(name,condition):
        if condition:evidence[name]=evidence.get(name,0)+1
    previous_tilt=None
    for frame in row["frames"]:
        if exercise=="squat" and view=="front":
            lh,rh,lk,rk,la,ra=[point(frame,i) for i in (11,12,13,14,15,16)]
            if all(p is not None for p in (lh,rh,lk,rk,la,ra)):
                feet=abs(la[0]-ra[0]);knees=abs(lk[0]-rk[0])
                mark("inward_knees",feet>.15 and knees<.65*feet)
            continue
        s,h,k,a,e=[point(frame,i) for i in (5,11,13,15,7)]
        if s is None or h is None:s,h,k,a,e=[point(frame,i) for i in (6,12,14,16,8)]
        if s is None or h is None:continue
        length=hypot(s[0]-h[0],s[1]-h[1])
        if length<.01:continue
        tilt=abs(s[1]-h[1])/length
        if exercise=="squat":mark("excess_torso_lean",tilt<.35)
        elif exercise=="pushup" and a is not None and abs(a[0]-s[0])>.1:
            alignment=angle(s,h,a)
            expected=s[1]+(a[1]-s[1])*(h[0]-s[0])/(a[0]-s[0])
            if alignment is not None and alignment<155:
                mark("sagging_hips",h[1]>expected);mark("raised_hips",h[1]<expected)
        elif exercise=="bicep_curl":
            if previous_tilt is None:previous_tilt=tilt
            mark("torso_swing",abs(tilt-previous_tilt)>.15)
            upper=angle(h,s,e)
            mark("elbow_drift",upper is not None and upper>35)
    flags.update(label for label,count in evidence.items() if count>=3)
    return {"rep_count":reps,"mistakes":sorted(flags&LABELS[exercise][view])}
