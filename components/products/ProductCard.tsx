
"use client";

import Image from "next/image";
import type { Product } from "@/types/product";
import {
  discountPercent,
  formatPrice,
  isDiscounted,
} from "@/lib/format";

type ProductCardProps = {
  product: Product;
  layout?: "grid" | "rail";
  onSelect?: (product: Product) => void;
};

export default function ProductCard({
  product,
  layout = "grid",
  onSelect,
}: ProductCardProps) {
  const discounted = isDiscounted(product);

  const percent = discounted
    ? discountPercent(
        product.price as number,
        product.oldPrice as number
      )
    : 0;

  const cardWidth =
    layout === "rail"
      ? "w-[165px] shrink-0 md:w-[255px]"
      : "w-full min-w-0";

  return (
    <article
      onClick={() => onSelect?.(product)}
      className={`group relative cursor-pointer overflow-hidden rounded-2xl border border-gray-100 bg-white transition-shadow duration-300 hover:shadow-md ${cardWidth}`}
    >
      {/* PRODUCT IMAGE */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-white md:aspect-square">
        <Image
          src={product.image}
          alt={product.name}
          fill
          draggable={false}
          className="pointer-events-none select-none object-contain p-2 transition-transform duration-300 group-hover:scale-105 sm:p-4"
          sizes={
            layout === "rail"
              ? "(max-width: 767px) 165px, 255px"
              : "(max-width: 767px) 50vw, 255px"
          }
        />

        {/* DISCOUNT BADGE */}
        {discounted && (
          <span className="absolute right-2 top-2 z-10 rounded-full bg-rose-600 px-2.5 py-1.5 text-[10px] font-black text-white shadow-sm sm:text-xs">
            {formatPrice(percent)}٪ تخفیف
          </span>
        )}

        {/* CATEGORY - DESKTOP */}
        {product.category && (
          <span className="absolute left-2 top-2 hidden rounded-full border border-gray-100 bg-white/95 px-3 py-1 text-[10px] font-bold text-gray-600 md:block">
            {product.category}
          </span>
        )}
      </div>

      {/* PRODUCT DETAILS - COMPACT ON MOBILE */}
      <div className="flex flex-col gap-0.5 border-t border-gray-100 px-2 py-1 text-right md:gap-2 md:p-4">
        {/* نام فقط یک خط؛ ادامه با سه‌نقطه */}
        <h3 className="truncate text-[11px] font-black leading-4 text-gray-900 md:text-sm md:leading-6">
          {product.name}
        </h3>

        {/* ردیف قیمت با ارتفاع ثابت تا تخفیف/قیمت قبلی چیدمان را جابه‌جا نکند */}
        <div className="mt-0.5 flex h-4 items-center gap-1 overflow-hidden whitespace-nowrap md:mt-1 md:h-8 md:gap-2">
          {typeof product.price === "number" ? (
            discounted ? (
              <>
                <span className="text-[11px] font-black text-rose-600 md:text-sm">
                  {formatPrice(product.price)} تومان
                </span>

                <span className="text-[10px] text-gray-400 line-through md:text-xs">
                  {formatPrice(product.oldPrice as number)}
                </span>
              </>
            ) : (
              <span className="text-[11px] font-black text-gray-900 md:text-sm">
                {formatPrice(product.price)} تومان
              </span>
            )
          ) : (
            <span className="text-[10px] font-bold text-gray-500 md:text-xs">
              تماس بگیرید
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
