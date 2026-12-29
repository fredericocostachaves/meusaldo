import type { ReactNode } from "react";

export type CardBrandId =
  | "visa"
  | "mastercard"
  | "elo"
  | "amex"
  | "hipercard"
  | "diners";

export type CardBrandOption = {
  id: CardBrandId;
  value: string;
  aliases: string[];
};

export const CARD_BRANDS: CardBrandOption[] = [
  { id: "visa", value: "Visa", aliases: ["visa"] },
  { id: "mastercard", value: "Mastercard", aliases: ["mastercard", "master card"] },
  { id: "elo", value: "Elo", aliases: ["elo"] },
  {
    id: "amex",
    value: "American Express",
    aliases: ["american express", "amex"],
  },
  { id: "hipercard", value: "Hipercard", aliases: ["hipercard"] },
  { id: "diners", value: "Diners Club", aliases: ["diners club", "diners"] },
];

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function cardBrandOption(value: string | null | undefined): CardBrandOption | null {
  if (!value) return null;
  const key = normalize(value);
  return (
    CARD_BRANDS.find(
      (brand) => normalize(brand.value) === key || brand.aliases.includes(key),
    ) ?? null
  );
}

function MastercardMark() {
  return (
    <svg viewBox="0 0 44 28" aria-hidden="true" className="h-6 w-auto">
      <circle cx="17" cy="14" r="10" fill="#EB001B" />
      <circle cx="27" cy="14" r="10" fill="#F79E1B" />
      <path
        d="M22 6.2a10 10 0 0 0 0 15.6 10 10 0 0 0 0-15.6Z"
        fill="#FF5F00"
      />
    </svg>
  );
}

function DinersMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 shrink-0">
      <circle cx="12" cy="12" r="11" fill="#fff" />
      <path
        d="M12 4a8 8 0 0 0-3 15.4V4.6A8 8 0 0 0 12 4Zm0 16a8 8 0 0 0 3-15.4v14.8A8 8 0 0 0 12 20Z"
        fill="#0079BE"
      />
      <circle cx="12" cy="12" r="5.4" fill="#0079BE" />
      <path d="M12 6.6v10.8" stroke="#fff" strokeWidth="1.4" />
    </svg>
  );
}

const badgeBase =
  "inline-flex h-7 shrink-0 select-none items-center justify-center gap-1.5 rounded-md px-2 text-[11px] font-extrabold leading-none";

const BADGES: Record<CardBrandId, ReactNode> = {
  visa: (
    <span className={`${badgeBase} border border-slate-200 bg-white px-2.5 text-[13px] italic tracking-tight text-[#1A1F71]`}>
      VISA
    </span>
  ),
  mastercard: (
    <span className={`${badgeBase} border border-slate-200 bg-white px-2`}>
      <MastercardMark />
    </span>
  ),
  elo: (
    <span className={`${badgeBase} bg-slate-900 px-2.5 text-[13px] lowercase tracking-tight text-white`}>
      <span className="mb-px flex -space-x-1">
        <i className="h-2 w-2 rounded-full bg-sky-400" />
        <i className="h-2 w-2 rounded-full bg-emerald-400" />
        <i className="h-2 w-2 rounded-full bg-yellow-400" />
      </span>
      elo
    </span>
  ),
  amex: (
    <span className={`${badgeBase} bg-[#006FCF] px-2 text-[8px] tracking-wide text-white`}>
      <span className="flex flex-col items-center leading-[0.95]">
        <span>AMERICAN</span>
        <span>EXPRESS</span>
      </span>
    </span>
  ),
  hipercard: (
    <span className={`${badgeBase} bg-[#C8102E] px-2.5 text-[11px] italic tracking-tight text-white`}>
      Hipercard
    </span>
  ),
  diners: (
    <span className={`${badgeBase} bg-[#0079BE] px-2 text-[10px] text-white`}>
      <DinersMark />
      Diners Club
    </span>
  ),
};

export function CardBrandBadge({
  brand,
  className = "",
}: {
  brand: string | null | undefined;
  className?: string;
}) {
  const option = cardBrandOption(brand);
  if (!option) {
    return (
      <span className={`text-xs font-medium text-slate-500 ${className}`}>
        {brand || "Cartão de crédito"}
      </span>
    );
  }
  return (
    <span title={option.value} aria-label={option.value} className={className}>
      {BADGES[option.id]}
    </span>
  );
}

export function BrandLogo({ id }: { id: CardBrandId }) {
  return BADGES[id];
}
