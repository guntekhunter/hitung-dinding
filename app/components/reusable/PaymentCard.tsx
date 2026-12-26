"use client";

import { BadgeCheck, Check, ShieldCheck } from "lucide-react";
import PaymentButton from "./PaymentButton";
import CountdownTimer from "./CountdownTimer";

interface PaymentCardProps {
  oldPrice: string;
  price: string;
  totalValue: string;
  todayPrice: string;
  discountText: string;
  countdown: string;
  features: Feature[];
  buttonText?: string;
  plan?: string;
  onSelect?: () => void;
  loading?: boolean;
}

interface Feature {
  title: string;
  description?: string;
}

export default function PaymentCard({
  oldPrice,
  price,
  totalValue,
  todayPrice,
  discountText,
  countdown,
  features,
  buttonText = "Dapatkan Akses Sekarang",
  plan,
  onSelect,
  loading = false,
}: PaymentCardProps) {
  const paymentHref = plan ? `/payment?plan=${plan}` : "/payment";

  return (
    <div className="bg-white rounded-md p-8 max-w-md w-full border-[#D9D9D9] border-[1.2px] font-mona-sans tracking-tight">
      {/* Old Price */}
      <p className="text-center text-3xl font-bold line-through decoration-red-500 decoration-[3px]">
        {oldPrice}
      </p>

      {/* Current Price */}
      <div className="flex justify-center items-start mt-2">
        <span className="text-3xl font-bold mt-2">Rp</span>
        <span className="text-7xl font-bold leading-none">{price}</span>
      </div>

      {/* Discount */}
      <div className="flex justify-center mt-6">
        <div className="bg-[#E8E3FF] rounded-full px-6 py-2">
          <p className="text-xs text-[#6B5CE7] font-medium">{discountText}</p>
        </div>
      </div>

      {/* Features */}
      <div className="mt-8 space-y-6">
        {features.map((feature, index) => (
          <div key={index} className="flex items-start gap-4">
            <Check className="w-6 h-6 text-[#7B6DED] shrink-0 mt-1" />

            <p className="text-[15px] leading-6 text-[#2E2E2E]">
              <span className="font-semibold">{feature.title}</span>{" "}
              {feature.description}
            </p>
          </div>
        ))}
      </div>

      {/* Value */}
      <div className="mt-10 text-center space-y-5">
        <div>
          <p className="text-sm text-gray-500">Hari Ini</p>
          <p className="text-2xl font-bold">{todayPrice}</p>
        </div>
        {/* Countdown */}
        <div className="mt-5 rounded-xl bg-[#E8E3FF] py-4">
          <p className="text-center text-[1rem] text-[#6B5CE7]">
            {/* <strong>Harga naik</strong> dalam{" "} */}
            <strong>
              <CountdownTimer initialTime={countdown} />
            </strong>
          </p>
        </div>
      </div>

      {/* CTA */}
      <div className="mt-8">
        {onSelect ? (
          <button
            type="button"
            disabled={loading}
            onClick={onSelect}
            className="w-full rounded-xl bg-[#826DF8] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-[#7058E8] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Memproses pembayaran..." : buttonText}
          </button>
        ) : (
          <PaymentButton href={paymentHref}>{buttonText}</PaymentButton>
        )}
      </div>

      <p className="text-xs text-center text-gray-500 mt-3">
        Harga ini hanya berlaku untuk peluncuran Rapi Studio.
      </p>

      {/* Guarantee */}
      <div className="flex justify-center gap-10 mt-8">
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 rounded-full bg-[#ECE9FF] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-[#7B6DED]" />
          </div>

          <div>
            <p className="text-sm font-medium">Garansi Uang</p>
            <p className="text-xs text-gray-500">Kembali</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="w-10 h-10 rounded-full bg-[#ECE9FF] flex items-center justify-center">
            <BadgeCheck className="w-5 h-5 text-[#7B6DED]" />
          </div>

          <div>
            <p className="text-sm font-medium">Jaminan</p>
            <p className="text-xs text-gray-500">Kepuasan</p>
          </div>
        </div>
      </div>
    </div>
  );
}
