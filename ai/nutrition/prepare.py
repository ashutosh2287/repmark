"""Build two outcome datasets from explicitly consented daily measurements."""
from collections import defaultdict
from statistics import mean
from ai.shared.datasets import ID_PATTERN, group_split, number, read_collection, require, write_version

FIELDS={"participant_id","day","consent","personalization_eligible","age","sex","height_cm","weight_kg","intake_kcal","intake_complete","steps","active_minutes","resistance_minutes"}

def validate_day(row):
    require(FIELDS<=set(row)<=FIELDS|{"pal_category"},"Unexpected or missing daily fields")
    if "pal_category" in row:require(row["pal_category"] in ("inactive","low_active","active","very_active"),"Invalid whole-day activity category")
    require(isinstance(row["participant_id"],str) and ID_PATTERN.fullmatch(row["participant_id"]),"Use random 32-character hexadecimal participant ID")
    require(row["consent"] is True and row["personalization_eligible"] is True,"Adult consent and eligibility required")
    require(type(row["day"]) is int and 0<=row["day"]<=3650,"Use relative day number")
    require(type(row["age"]) is int and 18<=row["age"]<=100,"Adult age required")
    require(row["sex"] in ("male","female","unspecified"),"Invalid calculation basis")
    for key,low,high in [("height_cm",100,250),("weight_kg",30,300),("intake_kcal",1,12000),("steps",0,100000),("active_minutes",0,1440),("resistance_minutes",0,1440)]:
        require(number(row[key],low,high),f"Invalid {key}")
    require(row["intake_complete"] is True,"Incomplete food logging is excluded")
    require(row["resistance_minutes"]<=row["active_minutes"],"Resistance minutes cannot exceed active minutes")
    return row


def consecutive(windows):
    return all(b["day"]==a["day"]+1 for a,b in zip(windows,windows[1:]))


def profile(rows):
    first=rows[0]
    profile={"participant_id":first["participant_id"],"start_day":first["day"],"age":first["age"],
            "sex":first["sex"],"height_cm":first["height_cm"]}
    # A directly recorded, consistent whole-day category makes the production energy equation comparable.
    categories={row.get("pal_category") for row in rows}
    if len(categories)==1 and None not in categories:profile["pal_category"]=categories.pop()
    return profile


def features(rows):
    return {**profile(rows),"mean_weight_kg":mean(r["weight_kg"] for r in rows),
            "mean_steps":mean(r["steps"] for r in rows),
            "mean_active_minutes":mean(r["active_minutes"] for r in rows),
            "mean_resistance_minutes":mean(r["resistance_minutes"] for r in rows)}


def derive(rows):
    """Nonoverlapping windows; prediction inputs never include future observations."""
    weekly=[]; maintenance=[]
    groups=defaultdict(list)
    for row in rows:
        groups[row["participant_id"]].append(row)
    for records in groups.values():
        records.sort(key=lambda r:r["day"])
        for start in range(0,len(records)-13,14):
            window=records[start:start+14]
            if not consecutive(window): continue
            previous,future=window[:7],window[7:]
            weekly.append({**features(previous),"mean_intake_kcal":mean(r["intake_kcal"] for r in previous),
                           "target_weight_change_kg":mean(r["weight_kg"] for r in future)-mean(r["weight_kg"] for r in previous)})
        for start in range(0,len(records)-27,28):
            window=records[start:start+28]
            if not consecutive(window): continue
            first,last=mean(r["weight_kg"] for r in window[:7]),mean(r["weight_kg"] for r in window[-7:])
            # Stable-weight intake is an observational proxy, not measured energy expenditure.
            if abs(last-first)/first<=.005:
                maintenance.append({**features(window[:7]),"target_stable_intake_kcal":mean(r["intake_kcal"] for r in window)})
    return weekly,maintenance


def prepare(root,seed,*,synthetic=False):
    rows=read_collection(root/"raw","daily*.jsonl")
    seen=set(); profiles={}
    for i,row in enumerate(rows,1):
        try:
            validate_day(row)
            key=(row["participant_id"],row["day"])
            require(key not in seen,"Duplicate participant/day")
            seen.add(key)
            identity=(row["age"],row["sex"],row["height_cm"])
            require(profiles.setdefault(row["participant_id"],identity)==identity,"Inconsistent participant profile")
        except (ValueError,TypeError,KeyError) as error:
            raise ValueError(f"Daily record {i}: {error}") from None
    # Consistent participant assignment across both targets, before deriving windows.
    raw_splits=group_split(rows,"participant_id",seed)
    datasets={}
    for split,daily in raw_splits.items():
        weekly,maintenance=derive(daily)
        require(weekly and maintenance,f"{split} needs both 14-day measured windows and stable 28-day windows; collect more records")
        datasets["weekly_"+split+".jsonl"]=weekly
        datasets["maintenance_"+split+".jsonl"]=maintenance
    days=defaultdict(set)
    for row in rows:days[row["participant_id"]].add(row["day"])
    def longest_run(values):
        longest=run=0;previous=None
        for day in sorted(values):
            run=run+1 if previous is not None and day==previous+1 else 1
            longest=max(longest,run);previous=day
        return longest
    support={"participants":len(days),"participants_with_56_consecutive_days":sum(longest_run(values)>=56 for values in days.values()),
             "splits":{name:{"windows":len(records),"participants":len({row["participant_id"] for row in records})} for name,records in datasets.items()}}
    return write_version(root,datasets,{"data_support":support,"source":"consented measured daily records","license":"participant permission for AI Gym model development",
        "consent_basis":"explicit adult consent and eligibility","synthetic":synthetic,"seed":seed,"split_version":"participant-chronological-v1",
        "sample_count":sum(len(rows) for rows in datasets.values()),"daily_record_count":len(rows),
        "maintenance_label":"observed mean intake during 28-day stable-weight period; proxy, not measured TDEE",
        "stability_definition":"first and last seven-day mean weights differ by at most 0.5%; quality criterion",
        "weekly_label":"next 7-day mean measured weight minus prior 7-day mean weight"})
