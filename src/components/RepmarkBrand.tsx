import Image from "next/image";

export default function RepmarkBrand({ mark = false, className = "" }: { mark?: boolean; className?: string }) {
  return <Image
    src={mark ? "/repmark-mark.svg" : "/repmark-wordmark.svg"}
    width={mark ? 128 : 744}
    height={mark ? 128 : 202}
    alt="Repmark"
    className={`block h-auto ${className}`}
    unoptimized
  />;
}
