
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
};

export default function ProductCard({
  product,
  layout = "grid",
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
      className={`group relative overflow-hidden rounded-2xl border border-gray-100 bg-white transition-shadow duration-300 hover:shadow-md ${cardWidth}`}
    >
      {/* PRODUCT IMAGE */}
      <div className="relative aspect-square w-full overflow-hidden bg-white">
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
        <span className="absolute left-2 top-2 hidden rounded-full border border-gray-100 bg-white/95 px-3 py-1 text-[10px] font-bold text-gray-600 md:block">
          {product.category}
        </span>
      </div>

      {/* PRODUCT DETAILS - DESKTOP */}
      <div className="hidden flex-col gap-2 border-t border-gray-100 p-4 text-right md:flex">
        <h3 className="line-clamp-2 min-h-12 text-sm font-black leading-6 text-gray-900">
          {product.name}
        </h3>

        {product.description && (
          <p className="line-clamp-2 min-h-10 text-xs leading-5 text-gray-500">
            {product.description}
          </p>
        )}

        <div className="mt-1 flex min-h-8 flex-wrap items-center gap-2">
          {typeof product.price === "number" ? (
            discounted ? (
              <>
                <span className="text-sm font-black text-rose-600">
                  {formatPrice(product.price)} تومان
                </span>

                <span className="text-xs text-gray-400 line-through">
                  {formatPrice(product.oldPrice as number)}
                </span>
              </>
            ) : (
              <span className="text-sm font-black text-gray-900">
                {formatPrice(product.price)} تومان
              </span>
            )
          ) : (
            <span className="text-xs font-bold text-gray-500">
              تماس بگیرید
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
