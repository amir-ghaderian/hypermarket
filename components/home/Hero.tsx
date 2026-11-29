
export default function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-gray-100 bg-white">
      {/* تزئینات ملایم */}
      <div className="absolute -left-32 -top-32 h-80 w-80 rounded-full bg-emerald-50 blur-3xl" />
      <div className="absolute -bottom-40 right-0 h-96 w-96 rounded-full bg-gray-50 blur-3xl" />

      <div className="relative mx-auto max-w-7xl px-5 py-9 sm:px-6 sm:py-14 md:py-20">
        <div className="grid items-center gap-10 md:grid-cols-2">

          {/* متن اصلی */}
          <div className="text-right">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-100 bg-white px-4 py-2 text-xs font-bold text-emerald-700">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              محصولات مصرفی و روزمره
            </div>

            <h1 className="text-3xl font-black leading-[1.5] tracking-tight text-gray-950 sm:text-5xl md:text-6xl">
              همه چیز برای
              <br />
              <span className="text-emerald-600">
                خریدی بهتر
              </span>
            </h1>

            <p className="mt-3 max-w-xl text-xs leading-7 text-gray-500 sm:mt-6 sm:text-base sm:leading-8">
              مجموعه‌ای از محصولات شوینده، نوشیدنی، بهداشتی و خوراکی،
              با انتخابی ساده و دسترسی سریع به محصولات مورد نیاز شما.
            </p>

            {/* دکمه‌ها */}
            <div className="mt-5 flex flex-wrap justify-start gap-3 sm:mt-8 sm:justify-end">
              <a
                href="#products"
                className="rounded-xl bg-emerald-700 px-6 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-800 sm:text-sm"
              >
                مشاهده محصولات
              </a>

              <a
                href="#contact"
                className="rounded-xl border border-gray-200 bg-white px-6 py-3 text-xs font-bold text-gray-700 transition hover:bg-gray-50 sm:text-sm"
              >
                ارتباط با ما
              </a>
            </div>

            {/* ویژگی‌ها فقط در نمایشگر بزرگ‌تر */}
            <div className="mt-8 hidden flex-wrap justify-end gap-3 sm:flex">
              {[
                "انتخاب متنوع",
                "محصولات کاربردی",
                "تأمین مطمئن",
              ].map((item) => (
                <div
                  key={item}
                  className="rounded-xl border border-gray-100 bg-white px-4 py-3 text-xs font-bold text-gray-600"
                >
                  <span className="ml-2 text-emerald-600">✓</span>
                  {item}
                </div>
              ))}
            </div>
          </div>

          {/* تصویر تزئینی دسکتاپ */}
          <div className="relative hidden md:block">
            <div className="relative mx-auto aspect-square max-w-[420px]">
              <div className="absolute inset-6 rounded-[3rem] bg-emerald-50" />

              <div className="absolute inset-10 flex items-center justify-center rounded-[2.5rem] border border-gray-100 bg-white shadow-sm">
                <div className="text-center">

                  <div className="relative inline-flex flex-col items-center">
                    <div className="text-4xl font-black tracking-tight text-emerald-950 sm:text-5xl">
                      هایپر<span className="text-emerald-600">مارکت</span>
                    </div>

                    <div className="mt-2 h-1 w-12 rounded-full bg-lime-500" />
                  </div>

                  <div className="mt-5 text-sm font-black text-gray-900">
                    خرید آسان، انتخاب مطمئن
                  </div>

                  <div className="mt-2 text-xs text-gray-400">
                    محصولات روزمره در یک مجموعه
                  </div>
                </div>
              </div>

              <div className="absolute -right-2 top-16 rounded-2xl border border-gray-100 bg-white px-5 py-4 shadow-lg">
                <div className="text-[11px] text-gray-400">
                  دسته‌بندی محبوب
                </div>
                <div className="mt-1 flex items-center gap-2 text-sm font-black text-gray-900">
                  <span>🧴</span>
                  شوینده
                </div>
              </div>

              <div className="absolute -bottom-2 left-2 rounded-2xl border border-gray-100 bg-white px-5 py-4 shadow-lg">
                <div className="text-[11px] text-gray-400">
                  محصولات روزمره
                </div>
                <div className="mt-1 flex items-center gap-2 text-sm font-black text-gray-900">
                  <span>🥤</span>
                  نوشیدنی
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
