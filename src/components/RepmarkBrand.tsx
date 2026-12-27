import Image from "next/image";

export default function RepmarkBrand({ mark = false, className = "" }: { mark?: boolean; className?: string }) {
  if (mark) return <Image src="/repmark-mark.svg" width={128} height={128} alt="Repmark" className={`block h-auto ${className}`} unoptimized/>;
  return <span className={`gym-wordmark ${className}`}>
    <Image src="/repmark-wordmark.svg" width={744} height={202} alt="Repmark" className="gym-wordmark-dark" unoptimized/>
    <Image src="/repmark-wordmark-light.svg" width={744} height={202} alt="Repmark" className="gym-wordmark-light" unoptimized/>
  </span>;
}
