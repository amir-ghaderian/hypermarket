
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

const money = (value: number | null | undefined) =>
  `${new Intl.NumberFormat("fa-IR").format(value ?? 0)} تومان`;

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
    void fetch("/api/auth").then((response) => response.json()).then((data) => {
      if (!data.user) window.location.href = "/admin/login";
      else if (data.user.role !== "admin") window.location.href = "/admin";
    });
    void loadProducts();
  }, [loadProducts]);

  function updateField(field: keyof typeof emptyForm, value: string) {
    setForm((previous) => ({ ...previous, [field]: value }));
  }

  /**
   * فایل انتخاب/رها‌شده از کامپیوتر را در Supabase Storage آپلود می‌کند
   * و آدرس عمومی برگشتی را در فیلد تصویر همین محصول قرار می‌دهد.
   */
  async function uploadImageFromComputer(file: File | null | undefined) {
    if (!file) return;
    if (!/\.(jpe?g|png|webp)$/i.test(file.name)) {
      setUploadError("فرمت تصویر پشتیبانی نمی‌شود (jpg/jpeg/png/webp).");
      return;
    }

    setUploadError("");
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/products/image", { method: "POST", body });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message);
      updateField("image", result.url as string);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "بارگذاری تصویر ناموفق بود.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function startEditing(product: Product) {
    if (product.variant_id === null) {
      setError("برای این کالا تنوع قابل ویرایش وجود ندارد.");
      return;
    }

    setEditingProduct(product);
    setForm({
      name: product.name,
      variantLabel: product.variant_label ?? "",
      saleUnit: product.sale_unit ?? "",
      purchasePrice: String(product.purchase_price ?? 0),
      salePrice: String(product.sale_price ?? 0),
      stock: String(product.stock ?? 0),
      category: product.category ?? "",
      image: product.image ?? "",
      oldPrice: product.old_price === null || product.old_price === undefined ? "" : String(product.old_price),
      description: product.description ?? "",
    });
    setMessage("");
    setError("");

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEditing() {
    setEditingProduct(null);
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
          purchasePrice: Number(form.purchasePrice),
          salePrice: Number(form.salePrice),
          stock: Number(form.stock),
          category: form.category.trim(),
          image: form.image.trim(),
          oldPrice: form.oldPrice.trim() === "" ? null : Number(form.oldPrice),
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
    const label = `«${product.name}»${product.product_code ? ` (کد ${product.product_code})` : ""}`;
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

      if (editingProduct && editingProduct.product_id === product.product_id) {
        setEditingProduct(null);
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
            <h2>{editingProduct ? "ویرایش کالا" : "ثبت کالای جدید"}</h2>
            <p>
              {editingProduct
                ? `کد مدل ${editingProduct.product_code} حفظ می‌شود. تغییرات را ذخیره کن.`
                : "کد مدل به‌صورت خودکار تولید می‌شود. مشخصات واریانت اختیاری است."}
            </p>
          </div>
        </div>

        <form className="product-form" onSubmit={handleSubmit}>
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
              onChange={(event) => updateField("name", event.target.value)}
              placeholder="مثلاً شامپو نارگیل حاجی شاکر"
              required
              maxLength={150}
            />
          </label>

          <label>
            مشخصات واریانت (اختیاری)
            <input
              value={form.variantLabel}
              onChange={(event) => updateField("variantLabel", event.target.value)}
              placeholder="مثلاً بسته ۶ عددی"
              maxLength={80}
            />
          </label>

          <label>
            واحد فروش *
            <input
              value={form.saleUnit}
              onChange={(event) => updateField("saleUnit", event.target.value)}
              placeholder="مثلاً عدد یا باکس"
              required
              maxLength={50}
            />
          </label>

          <label>
            قیمت خرید (تومان) *
            <input
              type="number"
              min="0"
              step="1"
              value={form.purchasePrice}
              onChange={(event) =>
                updateField("purchasePrice", event.target.value)
              }
              required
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
              onChange={(event) => updateField("stock", event.target.value)}
              required
            />
          </label>

          <label>
            دسته‌بندی فروشگاه
            <input
              value={form.category}
              onChange={(event) => updateField("category", event.target.value)}
              placeholder="مثلاً بهداشتی، شوینده، نوشیدنی، مواد غذایی"
              maxLength={50}
            />
          </label>

          <div style={{ gridColumn: "1 / -1" }}>
            <div style={{ marginBottom: 6, fontWeight: 700, fontSize: 13 }}>تصویر محصول</div>
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(event) => {
                event.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragActive(false);
                void uploadImageFromComputer(event.dataTransfer.files?.[0]);
              }}
              style={{
                border: dragActive ? "2px dashed #2f7d54" : "2px dashed #cfd8d1",
                borderRadius: 12,
                padding: "16px 14px",
                textAlign: "center",
                cursor: "pointer",
                background: dragActive ? "#f1f8f3" : "#fbfcfa",
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                style={{ display: "none" }}
                onChange={(event) => {
                  void uploadImageFromComputer(event.target.files?.[0]);
                }}
              />
              <strong>{uploading ? "در حال بارگذاری تصویر…" : "انتخاب فایل تصویر از کامپیوتر"}</strong>
              <div style={{ fontSize: 12, color: "#7a8a80", marginTop: 4 }}>
                برای انتخاب فایل کلیک کن یا آن را اینجا رها کن؛ تصویر در Supabase Storage ذخیره و آدرسش خودکار برای محصول ثبت می‌شود — JPG / JPEG / PNG / WebP
              </div>
            </div>
            {uploadError && (
              <p style={{ marginTop: 8, color: "#a13b30", fontSize: 13, fontWeight: 700 }}>{uploadError}</p>
            )}
            {form.image && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={form.image}
                  alt="پیش‌نمایش تصویر"
                  style={{ maxHeight: 110, borderRadius: 10, border: "1px solid #e2e8e3", background: "#fff", padding: 4 }}
                />
                <span style={{ fontSize: 12, color: "#7a8a80", wordBreak: "break-all" }}>{form.image}</span>
                <button
                  type="button"
                  className="refresh-button"
                  onClick={() => {
                    setUploadError("");
                    updateField("image", "");
                  }}
                  disabled={saving || uploading}
                >
                  حذف تصویر
                </button>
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
              onChange={(event) => updateField("oldPrice", event.target.value)}
              placeholder="خالی = بدون تخفیف"
            />
          </label>

          <label style={{ gridColumn: "1 / -1" }}>
            توضیحات محصول
            <textarea
              value={form.description}
              onChange={(event) => updateField("description", event.target.value)}
              placeholder="توضیحات کامل محصول که در فروشگاه نمایش داده می‌شود"
              rows={3}
              maxLength={1000}
              style={{ width: "100%", minHeight: 72, padding: "10px 12px", border: "1px solid #dfe4dc", borderRadius: 9, background: "#fbfcfa", font: "inherit", fontWeight: 400 }}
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

        {message && <p className="product-message success">{message}</p>}
        {error && <p className="product-message error">{error}</p>}
      </section>

      <section className="products-panel">
        <div className="products-panel-heading">
          <div>
            <h2>فهرست کالاهای انبار</h2>
            <p>برای اصلاح مشخصات یا موجودی، روی «ویرایش» بزن.</p>
          </div>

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
            هنوز کالایی ثبت نشده است. از فرم بالا اولین کالا را برای <StoreName /> ثبت کنید.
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
                {products.map((product) => (
                  <tr
                    key={`${product.product_id}-${product.variant_id ?? "none"}`}
                  >
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {product.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={product.image}
                            alt={product.name}
                            loading="lazy"
                            onError={(event) => {
                              (event.currentTarget as HTMLImageElement).style.visibility = "hidden";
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
                    <td>{product.purchase_price === null ? "—" : money(product.purchase_price)}</td>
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
                          : new Intl.NumberFormat("fa-IR").format(product.stock)}
                      </span>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="refresh-button"
                          onClick={() => startEditing(product)}
                          disabled={product.variant_id === null || saving || deleting !== null}
                        >
                          ویرایش
                        </button>
                        <button
                          type="button"
                          className="danger-button"
                          onClick={() => void handleDelete(product)}
                          disabled={saving || deleting !== null}
                        >
                          {deleting === product.product_id ? "در حال حذف..." : "حذف کالا"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
