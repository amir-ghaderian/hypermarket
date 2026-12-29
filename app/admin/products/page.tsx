"use client";

import { useCallback, useEffect, useState } from "react";
import StoreName from "@/components/store-name";

type Product = {
  product_id: string;
  product_code: string | null;
  name: string;
  category: string | null;
  description: string | null;
  image: string | null;
  old_price: number | null;
  variant_id: string | null;
  variant_code: string;
  variant_label: string | null;
  sale_unit: string | null;
  purchase_price: number | null;
  sale_price: number | null;
  stock: number | null;
};

const emptyForm = {
  name: "",
  variantLabel: "",
  saleUnit: "عدد",
  purchasePrice: "",
  salePrice: "",
  stock: "0",
  category: "",
  image: "",
  oldPrice: "",
  description: "",
};

const productCategories = [
  "بهداشتی",
  "شوینده",
  "نوشیدنی",
  "مواد غذایی",
  "سایر",
];

const money = (value: number | null | undefined) =>
  `${new Intl.NumberFormat("fa-IR").format(value ?? 0)} تومان`;

// ارقام فارسی و عربی را برای مرتب‌سازی به رقم انگلیسی تبدیل می‌کند.
function normalizeProductCode(value: string) {
  return value
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .trim();
}

// numeric:true باعث می‌شود بخش‌های عددی کد، عددی مرتب شوند نه الفبایی.
const productCodeCollator = new Intl.Collator("fa", {
  numeric: true,
  sensitivity: "base",
});

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productFormOpen, setProductFormOpen] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [availableImages, setAvailableImages] = useState<string[]>([]);
  const [imagesLoading, setImagesLoading] = useState(false);
  const [imagesError, setImagesError] = useState("");
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  const [imageSearch, setImageSearch] = useState("");

  const loadProducts = useCallback(async () => {
    setLoading(true);

    try {
      const response = await fetch("/api/products", {
        cache: "no-store",
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "دریافت کالاها ناموفق بود.");
      }

      setProducts(result.products);
      setError("");
    } catch {
      setError("دریافت فهرست کالاها ناموفق بود. اتصال برنامه را بررسی کن.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetch("/api/auth")
      .then((response) => response.json())
      .then((data) => {
        if (!data.user) window.location.href = "/admin/login";
        else if (data.user.role !== "admin") window.location.href = "/admin";
      });

    void loadProducts();
  }, [loadProducts]);

  function updateField(field: keyof typeof emptyForm, value: string) {
    setForm((previous) => ({ ...previous, [field]: value }));
  }

  /**
   * فقط فهرست تصویرهای موجود در public پروژه را می‌خواند.
   * هیچ فایلی آپلود یا در Supabase Storage ذخیره نمی‌شود.
   */
  const loadPublicImages = useCallback(async () => {
    setImagesLoading(true);
    setImagesError("");

    try {
      const response = await fetch("/api/products/image", {
        cache: "no-store",
      });
      const result = await response.json();

      if (!response.ok || !result.success || !Array.isArray(result.files)) {
        throw new Error(result.message || "دریافت فهرست تصاویر ناموفق بود.");
      }

      const imagePaths = result.files.filter(
        (file: unknown): file is string =>
          typeof file === "string" && file.startsWith("/"),
      );

      setAvailableImages(imagePaths);
    } catch (err) {
      setImagesError(
        err instanceof Error
          ? err.message
          : "دریافت فهرست تصاویر پوشهٔ public ناموفق بود.",
      );
    } finally {
      setImagesLoading(false);
    }
  }, []);

  function openImagePicker() {
    setImagePickerOpen(true);
    setImageSearch("");
    void loadPublicImages();
  }

  function startEditing(product: Product) {
    if (product.variant_id === null) {
      setError("برای این کالا تنوع قابل ویرایش وجود ندارد.");
      return;
    }

    setEditingProduct(product);
    setProductFormOpen(true);

    setForm({
      name: product.name,
      variantLabel: product.variant_label ?? "",
      saleUnit: product.sale_unit ?? "",
      purchasePrice:
        product.purchase_price === null
          ? ""
          : String(product.purchase_price),
      salePrice: String(product.sale_price ?? 0),
      stock: String(product.stock ?? 0),
      category: product.category ?? "",
      image: product.image ?? "",
      oldPrice:
        product.old_price === null || product.old_price === undefined
          ? ""
          : String(product.old_price),
      description: product.description ?? "",
    });

    setMessage("");
    setError("");

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEditing() {
    setEditingProduct(null);
    setProductFormOpen(false);
    setForm(emptyForm);
    setMessage("");
    setError("");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");
    setSaving(true);

    try {
      const isEditing = editingProduct !== null;

      const response = await fetch("/api/products", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEditing
            ? {
                productId: editingProduct.product_id,
                variantId: editingProduct.variant_id,
              }
            : {}),
          name: form.name.trim(),
          variantLabel: form.variantLabel.trim(),
          saleUnit: form.saleUnit.trim(),

          // قیمت خرید اختیاری است؛ مقدار خالی به‌صورت null ارسال می‌شود.
          purchasePrice:
            form.purchasePrice.trim() === ""
              ? null
              : Number(form.purchasePrice),

          salePrice: Number(form.salePrice),
          stock: Number(form.stock),
          category: form.category.trim(),
          image: form.image.trim(),
          oldPrice:
            form.oldPrice.trim() === ""
              ? null
              : Number(form.oldPrice),
          description: form.description.trim(),
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "ذخیرهٔ اطلاعات ناموفق بود.");
      }

      if (isEditing) {
        setMessage(
          `اطلاعات «${form.name.trim()}» با موفقیت اصلاح شد.`,
        );
      } else {
        setMessage(
          `کالا با موفقیت ثبت شد. کد مدل جدید: ${result.code}${
            result.warning ? ` — ${result.warning}` : ""
          }`,
        );
      }

      setEditingProduct(null);
      setForm(emptyForm);
      setProductFormOpen(false);

      await loadProducts();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "ذخیرهٔ اطلاعات ناموفق بود.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(product: Product) {
    const label = `«${product.name}»${
      product.product_code ? ` (کد ${product.product_code})` : ""
    }`;

    const confirmed = window.confirm(
      `حذف دائمی کالای ${label}\n\n` +
        "این عملیات بازگشت‌ناپذیر است. حذف تنها برای کالاهای بدون سابقهٔ فروش/خرید/گردش انبار و با موجودی صفر انجام می‌شود.",
    );

    if (!confirmed) return;

    setMessage("");
    setError("");
    setDeleting(product.product_id);

    try {
      const response = await fetch("/api/products", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: product.product_id }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "حذف کالا انجام نشد.");
      }

      if (
        editingProduct &&
        editingProduct.product_id === product.product_id
      ) {
        setEditingProduct(null);
        setProductFormOpen(false);
        setForm(emptyForm);
      }

      setMessage(result.message || "کالا حذف شد.");

      await loadProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حذف کالا انجام نشد.");
    } finally {
      setDeleting(null);
    }
  }

  // فقط ترتیب نمایش را تغییر می‌دهد؛ داده‌های دریافتی یا Supabase تغییر نمی‌کنند.
  const sortedProducts = [...products].sort((a, b) => {
    const codeA = normalizeProductCode(a.product_code ?? "");
    const codeB = normalizeProductCode(b.product_code ?? "");

    // کالاهای بدون کد در انتهای فهرست قرار می‌گیرند.
    if (!codeA && !codeB) return 0;
    if (!codeA) return 1;
    if (!codeB) return -1;

    return productCodeCollator.compare(codeA, codeB);
  });

  const normalizedSearch = normalizeProductCode(productSearch).toLocaleLowerCase("fa");

  const filteredProducts = normalizedSearch
    ? sortedProducts.filter((product) => {
        const code = normalizeProductCode(
          `${product.product_code ?? ""} ${product.variant_code ?? ""}`,
        ).toLocaleLowerCase("fa");

        const name = product.name.toLocaleLowerCase("fa");

        return (
          code.includes(normalizedSearch) ||
          name.includes(normalizedSearch)
        );
      })
    : sortedProducts;

  const modelCount = new Set(
    products.map((product) => product.product_id),
  ).size;

  return (
    <main className="products-page" dir="rtl">
      <header className="products-header">
        <div>
          <a className="back-link" href="/admin">
            ← بازگشت به داشبورد
          </a>
          <h1>کالاها و انبار</h1>
          <p>ثبت کالاها، قیمت‌ها و موجودی انبار (دادهٔ واقعی Supabase)</p>
        </div>

        <div className="products-count">
          <span>تعداد مدل‌ها</span>
          <strong>
            {new Intl.NumberFormat("fa-IR").format(modelCount)}
          </strong>
        </div>
      </header>

      <section className="products-panel">
        <div className="products-panel-heading">
          <div>
            <h2>
              {editingProduct ? "ویرایش کالا" : "ویرایش کالا و موجودی"}
            </h2>
            <p>
              {editingProduct
                ? `کد مدل ${editingProduct.product_code} حفظ می‌شود. تغییرات را ذخیره کن.`
                : "برای ثبت کالا یا اصلاح اطلاعات، از گزینه‌های زیر استفاده کن."}
            </p>
          </div>

          {!editingProduct && (
            <button
              className="refresh-button"
              type="button"
              onClick={() => {
                if (productFormOpen) {
                  setProductFormOpen(false);
                  setForm(emptyForm);
                  setMessage("");
                  setError("");
                } else {
                  setProductFormOpen(true);
                  setMessage("");
                  setError("");
                }
              }}
              disabled={saving}
            >
              {productFormOpen ? "بستن فرم" : "ثبت کالای جدید"}
            </button>
          )}
        </div>

        {productFormOpen && (
          <form className="product-form" onSubmit={handleSubmit}>
            <h3 style={{ gridColumn: "1 / -1", margin: 0 }}>
              {editingProduct ? "ویرایش اطلاعات کالا" : "ثبت کالای جدید"}
            </h3>

            {editingProduct && (
              <label>
                کد مدل
                <input value={editingProduct.product_code ?? ""} readOnly />
              </label>
            )}

            <label>
              نام مدل *
              <input
                value={form.name}
                onChange={(event) =>
                  updateField("name", event.target.value)
                }
                placeholder="مثلاً شامپو نارگیل حاجی شاکر"
                required
                maxLength={150}
              />
            </label>

            <label>
              مشخصات واریانت (اختیاری)
              <input
                value={form.variantLabel}
                onChange={(event) =>
                  updateField("variantLabel", event.target.value)
                }
                placeholder="مثلاً بسته ۶ عددی"
                maxLength={80}
              />
            </label>

            <label>
              واحد فروش *
              <input
                value={form.saleUnit}
                onChange={(event) =>
                  updateField("saleUnit", event.target.value)
                }
                placeholder="مثلاً عدد یا باکس"
                required
                maxLength={50}
              />
            </label>

            <label>
              قیمت خرید (تومان)
              <input
                type="number"
                min="0"
                step="1"
                value={form.purchasePrice}
                onChange={(event) =>
                  updateField("purchasePrice", event.target.value)
                }
                placeholder="اختیاری"
              />
            </label>

            <label>
              قیمت فروش (تومان) *
              <input
                type="number"
                min="0"
                step="1"
                value={form.salePrice}
                onChange={(event) =>
                  updateField("salePrice", event.target.value)
                }
                required
              />
            </label>

            <label>
              موجودی {editingProduct ? "فعلی" : "اولیه"} (بر اساس واحد فروش) *
              <input
                type="number"
                min="0"
                step="1"
                value={form.stock}
                onChange={(event) =>
                  updateField("stock", event.target.value)
                }
                required
              />
            </label>

            {/* دسته‌بندی به‌صورت فهرست انتخابی */}
            <label>
              دسته‌بندی فروشگاه
              <select
                value={form.category}
                onChange={(event) =>
                  updateField("category", event.target.value)
                }
                style={{
                  width: "100%",
                  minHeight: 42,
                  padding: "8px 12px",
                  border: "1px solid #dfe4dc",
                  borderRadius: 9,
                  background: "#fbfcfa",
                  font: "inherit",
                  color: "#242923",
                }}
              >
                <option value="">انتخاب دسته‌بندی</option>

                {productCategories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}

                {/* حفظ دسته‌بندی قدیمی در زمان ویرایش */}
                {form.category &&
                  !productCategories.includes(form.category) && (
                    <option value={form.category}>
                      {form.category} (دسته‌بندی فعلی)
                    </option>
                  )}
              </select>
            </label>

            <div style={{ gridColumn: "1 / -1" }}>
              <label
                style={{
                  display: "block",
                  fontWeight: 700,
                  fontSize: 13,
                  marginBottom: 6,
                }}
              >
                تصویر محصول
              </label>

              <p
                style={{
                  margin: "0 0 10px",
                  color: "#718078",
                  fontSize: 12,
                }}
              >
                تصویر از پوشهٔ public پروژه انتخاب می‌شود؛ فقط آدرس آن در
                اطلاعات محصولِ Supabase ذخیره خواهد شد.
              </p>

              <div
                style={{
                  display: "flex",
                  gap: 8,
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <button
                  type="button"
                  className="refresh-button"
                  onClick={openImagePicker}
                  disabled={saving || imagesLoading}
                >
                  {imagesLoading
                    ? "در حال خواندن تصاویر…"
                    : "انتخاب از تصاویر پروژه"}
                </button>

                {form.image && (
                  <button
                    type="button"
                    className="refresh-button"
                    onClick={() => updateField("image", "")}
                    disabled={saving}
                  >
                    حذف تصویر انتخاب‌شده
                  </button>
                )}
              </div>

              <label
                style={{
                  display: "block",
                  marginTop: 10,
                  fontSize: 12,
                  color: "#52635a",
                }}
              >
                آدرس تصویر (قابل ویرایش)
                <input
                  type="text"
                  dir="ltr"
                  value={form.image}
                  onChange={(event) =>
                    updateField("image", event.target.value)
                  }
                  placeholder="/images/products/179.webp"
                  style={{
                    width: "100%",
                    marginTop: 5,
                    textAlign: "left",
                  }}
                />
              </label>

              {imagePickerOpen && (
                <div
                  style={{
                    marginTop: 12,
                    padding: 12,
                    border: "1px solid #dfe7e1",
                    borderRadius: 12,
                    background: "#fbfcfa",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <strong style={{ fontSize: 13 }}>
                      تصاویر موجود در public/images/products
                    </strong>

                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="refresh-button"
                        onClick={() => void loadPublicImages()}
                        disabled={imagesLoading}
                      >
                        تازه‌سازی
                      </button>

                      <button
                        type="button"
                        className="refresh-button"
                        onClick={() => setImagePickerOpen(false)}
                      >
                        بستن
                      </button>
                    </div>
                  </div>

                  <input
                    type="search"
                    value={imageSearch}
                    onChange={(event) =>
                      setImageSearch(event.target.value)
                    }
                    placeholder="جست‌وجوی نام یا مسیر تصویر…"
                    style={{
                      width: "100%",
                      marginTop: 10,
                      marginBottom: 10,
                    }}
                  />

                  {imagesLoading ? (
                    <p
                      style={{
                        margin: 8,
                        color: "#718078",
                        fontSize: 13,
                      }}
                    >
                      در حال خواندن فهرست تصاویر…
                    </p>
                  ) : imagesError ? (
                    <p
                      style={{
                        margin: 8,
                        color: "#a13b30",
                        fontSize: 13,
                        fontWeight: 700,
                      }}
                    >
                      {imagesError}
                    </p>
                  ) : availableImages.length === 0 ? (
                    <p
                      style={{
                        margin: 8,
                        color: "#718078",
                        fontSize: 13,
                      }}
                    >
                      تصویری پیدا نشد. فایل‌ها را داخل پوشهٔ
                      public/images/products قرار بده.
                    </p>
                  ) : availableImages.filter((imagePath) =>
                      imagePath
                        .toLowerCase()
                        .includes(imageSearch.trim().toLowerCase()),
                    ).length === 0 ? (
                    <p
                      style={{
                        margin: 8,
                        color: "#718078",
                        fontSize: 13,
                      }}
                    >
                      تصویری با این عبارت پیدا نشد.
                    </p>
                  ) : (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fill, minmax(112px, 1fr))",
                        gap: 10,
                        maxHeight: 360,
                        overflowY: "auto",
                      }}
                    >
                      {availableImages
                        .filter((imagePath) =>
                          imagePath
                            .toLowerCase()
                            .includes(imageSearch.trim().toLowerCase()),
                        )
                        .map((imagePath) => (
                          <button
                            key={imagePath}
                            type="button"
                            onClick={() => {
                              updateField("image", imagePath);
                              setImagePickerOpen(false);
                            }}
                            title={`انتخاب ${imagePath}`}
                            style={{
                              minWidth: 0,
                              padding: 7,
                              border:
                                form.image === imagePath
                                  ? "2px solid #2f7d54"
                                  : "1px solid #dfe7e1",
                              borderRadius: 9,
                              background:
                                form.image === imagePath
                                  ? "#f0f8f2"
                                  : "#fff",
                              cursor: "pointer",
                              textAlign: "center",
                            }}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={imagePath}
                              alt=""
                              loading="lazy"
                              style={{
                                width: "100%",
                                height: 86,
                                objectFit: "contain",
                                display: "block",
                              }}
                            />

                            <span
                              style={{
                                display: "block",
                                marginTop: 5,
                                fontSize: 10,
                                color: "#52635a",
                                overflowWrap: "anywhere",
                              }}
                            >
                              {imagePath.split("/").pop()}
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {form.image && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    marginTop: 10,
                    flexWrap: "wrap",
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={form.image}
                    alt="پیش‌نمایش تصویر"
                    style={{
                      maxWidth: 140,
                      maxHeight: 110,
                      objectFit: "contain",
                      borderRadius: 10,
                      border: "1px solid #e2e8e3",
                      background: "#fff",
                      padding: 4,
                    }}
                  />

                  <span
                    dir="ltr"
                    style={{
                      fontSize: 12,
                      color: "#7a8a80",
                      wordBreak: "break-all",
                    }}
                  >
                    {form.image}
                  </span>
                </div>
              )}
            </div>

            <label>
              قیمت قبل از تخفیف (اختیاری)
              <input
                type="number"
                min="0"
                step="1"
                value={form.oldPrice}
                onChange={(event) =>
                  updateField("oldPrice", event.target.value)
                }
                placeholder="خالی = بدون تخفیف"
              />
            </label>

            <label style={{ gridColumn: "1 / -1" }}>
              توضیحات محصول
              <textarea
                value={form.description}
                onChange={(event) =>
                  updateField("description", event.target.value)
                }
                placeholder="توضیحات کامل محصول که در فروشگاه نمایش داده می‌شود"
                rows={3}
                maxLength={1000}
                style={{
                  width: "100%",
                  minHeight: 72,
                  padding: "10px 12px",
                  border: "1px solid #dfe4dc",
                  borderRadius: 9,
                  background: "#fbfcfa",
                  font: "inherit",
                  fontWeight: 400,
                }}
              />
            </label>

            <div className="product-form-actions">
              <button type="submit" disabled={saving}>
                {saving
                  ? "در حال ذخیره..."
                  : editingProduct
                    ? "ذخیرهٔ تغییرات"
                    : "ثبت کالا"}
              </button>

              {editingProduct && (
                <button
                  type="button"
                  className="refresh-button"
                  onClick={cancelEditing}
                  disabled={saving}
                >
                  انصراف
                </button>
              )}
            </div>
          </form>
        )}

        {message && (
          <p className="product-message success">{message}</p>
        )}

        {error && (
          <p className="product-message error">{error}</p>
        )}
      </section>

      <section className="products-panel">
        <div className="products-panel-heading">
          <div>
            <h2>فهرست کالاهای انبار</h2>
            <p>برای اصلاح مشخصات یا موجودی، روی «ویرایش» بزن.</p>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "end",
            justifyContent: "space-between",
            gap: 12,
            marginBottom: 20,
            flexWrap: "wrap",
          }}
        >
          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              flex: "1 1 280px",
              maxWidth: 520,
              color: "#424940",
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            جست‌وجوی کد یا نام کالا
            <input
              className="product-search-input"
              type="search"
              value={productSearch}
              onChange={(event) =>
                setProductSearch(event.target.value)
              }
              placeholder="مثلاً K102 یا نام کالا"
              style={{
                width: "100%",
                minHeight: 44,
                padding: "10px 12px",
                color: "#242923",
                background: "#fbfcfa",
                border: "1px solid #dfe4dc",
                borderRadius: 9,
                outline: "none",
                font: "inherit",
                fontWeight: 400,
              }}
            />
          </label>

          <button
            className="refresh-button"
            type="button"
            onClick={() => void loadProducts()}
            disabled={loading}
          >
            {loading ? "در حال دریافت..." : "به‌روزرسانی"}
          </button>
        </div>

        {loading ? (
          <p className="products-empty">در حال دریافت کالاها...</p>
        ) : products.length === 0 ? (
          <p className="products-empty">
            هنوز کالایی ثبت نشده است. از فرم بالا اولین کالا را برای{" "}
            <StoreName /> ثبت کنید.
          </p>
        ) : (
          <div className="products-table-wrap">
            <table className="products-table">
              <thead>
                <tr>
                  <th>کد مدل</th>
                  <th>نام مدل</th>
                  <th>مشخصات واریانت</th>
                  <th>واحد فروش</th>
                  <th>قیمت خرید</th>
                  <th>قیمت فروش</th>
                  <th>موجودی</th>
                  <th>عملیات</th>
                </tr>
              </thead>

              <tbody>
                {filteredProducts.map((product) => (
                  <tr
                    key={`${product.product_id}-${product.variant_id ?? "none"}`}
                  >
                    <td>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        {product.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={product.image}
                            alt={product.name}
                            loading="lazy"
                            onError={(event) => {
                              (
                                event.currentTarget as HTMLImageElement
                              ).style.visibility = "hidden";
                            }}
                            style={{
                              width: 34,
                              height: 34,
                              objectFit: "cover",
                              borderRadius: 6,
                              border: "1px solid #e2e8e3",
                              background: "#f6f8f6",
                              flex: "0 0 auto",
                            }}
                          />
                        ) : null}

                        <span>{product.product_code || "—"}</span>
                      </div>
                    </td>

                    <td>{product.name}</td>
                    <td>{product.variant_label || "—"}</td>
                    <td>{product.sale_unit || "—"}</td>

                    <td>
                      {product.purchase_price === null
                        ? "—"
                        : money(product.purchase_price)}
                    </td>

                    <td>{money(product.sale_price)}</td>

                    <td>
                      <span
                        className={
                          (product.stock ?? 0) <= 2
                            ? "stock-badge low"
                            : "stock-badge"
                        }
                      >
                        {product.stock === null
                          ? "بدون رکورد"
                          : new Intl.NumberFormat("fa-IR").format(
                              product.stock,
                            )}
                      </span>
                    </td>

                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="refresh-button"
                          onClick={() => startEditing(product)}
                          disabled={
                            product.variant_id === null ||
                            saving ||
                            deleting !== null
                          }
                        >
                          ویرایش
                        </button>

                        <button
                          type="button"
                          className="danger-button"
                          onClick={() => void handleDelete(product)}
                          disabled={saving || deleting !== null}
                        >
                          {deleting === product.product_id
                            ? "در حال حذف..."
                            : "حذف کالا"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {filteredProducts.length === 0 && (
                  <tr>
                    <td
                      colSpan={8}
                      style={{
                        textAlign: "center",
                        padding: 24,
                      }}
                    >
                      کالایی با این کد یا نام پیدا نشد.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}