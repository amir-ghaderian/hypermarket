
"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { Product } from "@/types/product";
import ProductCard from "@/components/products/ProductCard";

const categories = [
  {
    id: "بهداشتی",
    title: "بهداشتی",
    description: "محصولات بهداشتی و مراقبت شخصی",
    emoji: "🧼",
  },
  {
    id: "شوینده",
    title: "شوینده",
    description: "انواع شوینده و محصولات نظافتی",
    emoji: "🧴",
  },
  {
    id: "نوشیدنی",
    title: "نوشیدنی",
    description: "انواع نوشیدنی و آب آشامیدنی",
    emoji: "🥤",
  },
  {
    id: "مواد غذایی",
    title: "مواد غذایی",
    description: "انواع مواد غذایی و خوراکی",
    emoji: "🥫",
  },
] as const;

type Category = (typeof categories)[number];

type ProductCatalogProps = {
  products: Product[];
};

type DragState = {
  pointerId: number;
  startX: number;
  startScrollLeft: number;
  rtl: boolean;
};

// ========================================
// HORIZONTAL PRODUCT SCROLLER
// ========================================

function ProductHorizontalScroller({
  products,
}: {
  products: Product[];
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const dragRef = useRef<DragState | null>(null);

  // تبدیل چرخ ماوس به اسکرول افقی
  useEffect(() => {
    const element = scrollRef.current;

    if (!element) return;

    const handleWheel = (event: WheelEvent) => {
      const maxScroll =
        element.scrollWidth - element.clientWidth;

      if (maxScroll <= 0) return;

      const delta =
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
          ? event.deltaX
          : event.deltaY;

      if (delta === 0) return;

      const rtl =
        window.getComputedStyle(element).direction === "rtl";

      const current = element.scrollLeft;

      const min = rtl ? -maxScroll : 0;
      const max = rtl ? 0 : maxScroll;

      const next = Math.max(
        min,
        Math.min(max, current + (rtl ? -delta : delta))
      );

      // اگر به انتهای مسیر رسیده‌ایم، اجازه اسکرول صفحه را بده
      if (Math.abs(next - current) < 1) return;

      event.preventDefault();

      element.scrollLeft = next;
    };

    element.addEventListener("wheel", handleWheel, {
      passive: false,
    });

    return () => {
      element.removeEventListener("wheel", handleWheel);
    };
  }, []);

  // شروع کشیدن با ماوس
  const handlePointerDown = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    if (event.pointerType !== "mouse" || event.button !== 0) {
      return;
    }

    const element = event.currentTarget;

    const rtl =
      window.getComputedStyle(element).direction === "rtl";

    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: element.scrollLeft,
      rtl,
    };

    element.setPointerCapture(event.pointerId);
  };

  // حرکت ردیف با کشیدن ماوس
  const handlePointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    const drag = dragRef.current;

    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    const element = event.currentTarget;

    const distance = event.clientX - drag.startX;

  const nextPosition = drag.rtl
  ? drag.startScrollLeft - distance
  : drag.startScrollLeft - distance;
  
    element.scrollLeft = nextPosition;

    event.preventDefault();
  };

  const handlePointerEnd = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  };

  return (
    <div
      ref={scrollRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
      onDragStart={(event) => event.preventDefault()}
      className="w-full overflow-x-auto overflow-y-hidden cursor-grab active:cursor-grabbing select-none rounded-xl pb-3"
      style={{
        scrollbarWidth: "auto",
        WebkitOverflowScrolling: "touch",
        overscrollBehaviorX: "contain",
        touchAction: "pan-x",
      }}
    >
      <div className="flex w-max items-stretch gap-3 px-1 sm:gap-5">
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            layout="rail"
          />
        ))}
      </div>
    </div>
  );
}

// ========================================
// MAIN PRODUCT CATALOG
// ========================================

export default function ProductCatalog({
  products,
}: ProductCatalogProps) {
  const [activeCategory, setActiveCategory] =
    useState<Category | null>(null);

  const getCategoryProducts = (category: Category) => {
    return products.filter(
      (product) => product.category === category.id
    );
  };

  // حرکت به ردیف دسته انتخاب شده
  const scrollToCategory = (category: Category) => {
    document
      .getElementById(`category-${category.id}`)
      ?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
  };

  // قفل کردن صفحه هنگام باز بودن مودال
  useEffect(() => {
    if (!activeCategory) return;

    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActiveCategory(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeCategory]);

  return (
    <>
      <div className="space-y-7 sm:space-y-10">

        {/* CATEGORY NAVIGATION */}
        <section aria-label="دسته‌بندی محصولات">
          <h3 className="mb-3 text-base font-black text-gray-900">
            دسته‌بندی محصولات
          </h3>

          <div
            className="flex gap-3 overflow-x-auto overflow-y-hidden pb-3"
            style={{
              scrollbarWidth: "thin",
              WebkitOverflowScrolling: "touch",
            }}
          >
            {categories.map((category) => {
              const count =
                getCategoryProducts(category).length;

              return (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => scrollToCategory(category)}
                  className="flex w-[105px] shrink-0 flex-col items-center rounded-2xl border border-gray-100 bg-white p-2.5 transition hover:border-emerald-200 hover:shadow-sm sm:w-[125px] sm:p-3"
                >
                  <span className="flex h-14 w-full items-center justify-center rounded-xl bg-gray-50 text-3xl">
                    {category.emoji}
                  </span>

                  <span className="mt-2 text-xs font-black text-gray-800">
                    {category.title}
                  </span>

                  <span className="mt-1 text-[10px] text-gray-400">
                    {count} محصول
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* CATEGORY PRODUCT ROWS */}
        <div className="space-y-7 sm:space-y-10">
          {categories.map((category) => {
            const categoryProducts =
              getCategoryProducts(category);

            if (categoryProducts.length === 0) return null;

            return (
              <section
                key={category.id}
                id={`category-${category.id}`}
                className="scroll-mt-24 overflow-hidden rounded-2xl border border-gray-100 bg-white p-3 sm:rounded-3xl sm:p-5"
              >
                {/* CATEGORY TITLE */}
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="text-xl">
                      {category.emoji}
                    </span>

                    <div className="text-right">
                      <h3 className="text-sm font-black text-gray-900 sm:text-base">
                        {category.title}
                      </h3>

                      <p className="mt-0.5 text-[10px] text-gray-400">
                        {categoryProducts.length} محصول
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveCategory(category)}
                    className="shrink-0 rounded-full px-2 py-2 text-[10px] font-bold text-emerald-700 transition hover:bg-emerald-50 sm:text-xs"
                  >
                    برای دیدن همه
                    <span className="mr-1">←</span>
                  </button>
                </div>

                {/* IMPROVED HORIZONTAL SCROLL */}
                <ProductHorizontalScroller
                  products={categoryProducts}
                />
              </section>
            );
          })}
        </div>
      </div>

      {/* ==================================
          CATEGORY MODAL
      ================================== */}
      {activeCategory && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-gray-950/50 sm:items-center sm:p-5"
          onClick={() => setActiveCategory(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`محصولات ${activeCategory.title}`}
            onClick={(event) => event.stopPropagation()}
            className="flex h-[94dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl sm:h-auto sm:max-h-[88dvh] sm:max-w-5xl sm:rounded-3xl"
          >
            {/* MODAL HEADER */}
            <div className="flex shrink-0 items-center justify-between border-b border-gray-100 bg-white px-4 py-4 sm:px-7">
              <div className="flex items-center gap-3">
                <span className="text-3xl">
                  {activeCategory.emoji}
                </span>

                <div>
                  <h2 className="text-base font-black text-gray-900">
                    {activeCategory.title}
                  </h2>

                  <p className="mt-1 text-[10px] text-gray-400">
                    {getCategoryProducts(activeCategory).length} محصول
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveCategory(null)}
                aria-label="بستن"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-2xl text-gray-600 hover:bg-gray-200"
              >
                ×
              </button>
            </div>

            {/* ALL PRODUCTS */}
            <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-6">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
                {getCategoryProducts(activeCategory).map(
                  (product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      layout="grid"
                    />
                  )
                )}
              </div>
            </div>

            {/* MODAL FOOTER */}
            <div className="shrink-0 border-t border-gray-100 bg-white p-3 text-center">
              <button
                type="button"
                onClick={() => setActiveCategory(null)}
                className="w-full rounded-xl bg-gray-950 py-3 text-xs font-bold text-white hover:bg-gray-800 sm:w-auto sm:px-12"
              >
                بستن
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
