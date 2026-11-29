import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  ArrowLeft,
  Upload,
  Loader2,
  ImageOff,
  Database,
} from "lucide-react";
import { toast } from "sonner";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import {
  adminListProducts,
  createProduct,
  deleteProduct,
  fetchProducts,
  importCatalogFromCode,
  updateProduct,
  type Product,
  type ProductInput,
  type ProductVariant,
} from "@/lib/productsStorage";
import app from "@/lib/firebase";
import {
  DEFAULT_FULFILLMENT,
  FULFILLMENT_ADMIN_LABEL,
  FULFILLMENT_VALUES,
  resolveFulfillment,
  type Fulfillment,
} from "@shared/fulfillment";
import { getStorage, ref, uploadBytes, getDownloadURL } from "firebase/storage";

// ─── Types ────────────────────────────────────────────────────────────────────

type Category =
  | "PEPTIDE BIOREGULATORS"
  | "ANTI AGING-LONGEVITY"
  | "NUTRITIONAL SUPPLEMENTS";

interface VariantFormData {
  id: string;
  name: string;
  priceUSD: number;
  priceEUR: number;
  inStock: boolean;
  // Carried through unchanged (not edited in this form)
  image?: string;
  imageAlt?: string;
}

const VARIANT_PRESETS: Array<Pick<VariantFormData, "id" | "name">> = [
  { id: "20-count", name: "20 Capsules" },
  { id: "60-count", name: "60 Capsules" },
];

interface ProductFormData {
  id: string;
  name: string;
  category: Category;
  description: string;
  priceUSD: number;
  priceEUR: number;
  rating: number;
  image: string;
  imageAlt: string;
  benefitsText: string; // one per line → array on save
  ingredientsText: string; // one per line → array on save
  usage: string;
  seriesInfo: string;
  in_stock: boolean;
  fulfillment: Fulfillment;
  variants: VariantFormData[];
  manufacturer: string;
  lotNumber: string;
  expiryDate: string;
  coaUrl: string;
}

const CATEGORIES: Category[] = [
  "PEPTIDE BIOREGULATORS",
  "ANTI AGING-LONGEVITY",
  "NUTRITIONAL SUPPLEMENTS",
];

const CATEGORY_COLORS: Record<Category, string> = {
  "PEPTIDE BIOREGULATORS": "bg-blue-100 text-blue-800",
  "ANTI AGING-LONGEVITY": "bg-purple-100 text-purple-800",
  "NUTRITIONAL SUPPLEMENTS": "bg-green-100 text-green-800",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function emptyForm(): ProductFormData {
  return {
    id: "",
    name: "",
    category: "PEPTIDE BIOREGULATORS",
    description: "",
    priceUSD: 0,
    priceEUR: 0,
    rating: 4.8,
    image: "",
    imageAlt: "",
    benefitsText: "",
    ingredientsText: "",
    usage: "",
    seriesInfo: "",
    in_stock: true,
    fulfillment: DEFAULT_FULFILLMENT,
    variants: [],
    manufacturer: "",
    lotNumber: "",
    expiryDate: "",
    coaUrl: "",
  };
}

function productToForm(p: Product): ProductFormData {
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    description: p.description,
    priceUSD: p.priceUSD,
    priceEUR: p.priceEUR,
    rating: p.rating,
    image: p.image ?? "",
    imageAlt: p.imageAlt ?? "",
    benefitsText: (p.benefits ?? []).join("\n"),
    ingredientsText: (p.ingredients ?? []).join("\n"),
    usage: p.usage ?? "",
    seriesInfo: p.seriesInfo ?? "",
    in_stock: p.in_stock !== false, // default true
    fulfillment: resolveFulfillment(p.id, p.fulfillment),
    variants: (p.variants ?? []).map((v) => ({
      id: v.id,
      name: v.name,
      priceUSD: v.priceUSD,
      priceEUR: v.priceEUR,
      inStock: v.inStock !== false,
      image: v.image,
      imageAlt: v.imageAlt,
    })),
    manufacturer: p.manufacturer ?? "",
    lotNumber: p.lotNumber ?? "",
    expiryDate: p.expiryDate ?? "",
    coaUrl: p.coaUrl ?? "",
  };
}

function lines(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

/** Form → API payload (camelCase, same shape as the catalog seed). */
function formToInput(form: ProductFormData): ProductInput {
  const variants: ProductVariant[] = form.variants.map((v) => ({
    id: v.id.trim(),
    name: v.name.trim(),
    priceUSD: v.priceUSD,
    priceEUR: v.priceEUR,
    inStock: v.inStock,
    ...(v.image ? { image: v.image } : {}),
    ...(v.imageAlt ? { imageAlt: v.imageAlt } : {}),
  }));
  // With sizes, the listing "from" price is the first size — keep them in sync.
  const first = variants[0];
  return {
    name: form.name.trim(),
    category: form.category,
    description: form.description,
    priceUSD: first ? first.priceUSD : form.priceUSD,
    priceEUR: first ? first.priceEUR : form.priceEUR,
    rating: form.rating,
    sizes: Math.max(1, variants.length),
    image: form.image.trim() || null,
    imageAlt: form.imageAlt.trim() || null,
    benefits: lines(form.benefitsText),
    ingredients: lines(form.ingredientsText),
    usage: form.usage.trim() || null,
    seriesInfo: form.seriesInfo.trim() || null,
    in_stock: form.in_stock,
    fulfillment: form.fulfillment,
    variants,
    manufacturer: form.manufacturer.trim() || null,
    lotNumber: form.lotNumber.trim() || null,
    expiryDate: form.expiryDate.trim() || null,
    coaUrl: form.coaUrl.trim() || null,
  };
}

function formatPrices(p: Product): string {
  if (p.variants && p.variants.length > 0) {
    return p.variants.map((v) => `$${Number(v.priceUSD).toFixed(2)}`).join(" / ");
  }
  return `$${Number(p.priceUSD).toFixed(2)}`;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function ProductManager() {
  const [, setLocation] = useLocation();

  // List state
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("all");

  // Sheet / form state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState<ProductFormData>(emptyForm());
  const [saving, setSaving] = useState(false);

  // Image upload
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Catalog import (seed from products.ts)
  const [importing, setImporting] = useState(false);
  const [importConfirmOpen, setImportConfirmOpen] = useState(false);

  // ── Load ──────────────────────────────────────────────────────────────────

  useEffect(() => {
    loadProducts();
  }, []);

  async function loadProducts() {
    setLoading(true);
    try {
      // Admin API reads Firestore directly (fresh, no code-catalog fallback)
      setProducts(await adminListProducts());
    } catch (err: any) {
      toast.error(`Could not load live products: ${err?.message ?? "Unknown error"}`);
      // Still show something useful (public read, may be the code catalog)
      setProducts(await fetchProducts().catch(() => []));
    } finally {
      setLoading(false);
    }
  }

  // ── Filter ────────────────────────────────────────────────────────────────

  const filtered = products.filter((p) => {
    const q = searchQuery.toLowerCase();
    const matchSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q);
    const matchCat =
      activeCategory === "all" || p.category === activeCategory;
    return matchSearch && matchCat;
  });

  // ── Open sheet ────────────────────────────────────────────────────────────

  function openAdd() {
    setForm(emptyForm());
    setIsEditing(false);
    setSheetOpen(true);
  }

  function openEdit(product: Product) {
    setForm(productToForm(product));
    setIsEditing(true);
    setSheetOpen(true);
  }

  // ── Auto-generate id from name (add mode only) ────────────────────────────

  function handleNameChange(name: string) {
    setForm((prev) => ({
      ...prev,
      name,
      id: isEditing ? prev.id : slugify(name),
    }));
  }

  // ── Sizes (variants) ──────────────────────────────────────────────────────

  function updateVariant(index: number, patch: Partial<VariantFormData>) {
    setForm((prev) => ({
      ...prev,
      variants: prev.variants.map((v, i) => (i === index ? { ...v, ...patch } : v)),
    }));
  }

  function addVariant() {
    setForm((prev) => {
      const preset = VARIANT_PRESETS.find(
        (p) => !prev.variants.some((v) => v.id === p.id)
      );
      return {
        ...prev,
        variants: [
          ...prev.variants,
          {
            id: preset?.id ?? "",
            name: preset?.name ?? "",
            priceUSD: 0,
            priceEUR: 0,
            inStock: true,
          },
        ],
      };
    });
  }

  function removeVariant(index: number) {
    setForm((prev) => ({
      ...prev,
      variants: prev.variants.filter((_, i) => i !== index),
    }));
  }

  // ── Image upload ──────────────────────────────────────────────────────────

  async function handleImageUpload(file: File) {
    setUploading(true);
    try {
      if (!app) throw new Error("Firebase is not configured");
      const storage = getStorage(app);
      const ext = file.name.split(".").pop();
      const filename = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const storageRef = ref(storage, `products/${filename}`);

      await uploadBytes(storageRef, file);
      const downloadURL = await getDownloadURL(storageRef);

      setForm((prev) => ({ ...prev, image: downloadURL }));
      toast.success("Image uploaded");
    } catch (err: any) {
      toast.error(`Upload failed: ${err?.message ?? "Unknown error"}`);
    } finally {
      setUploading(false);
    }
  }

  // ── Save ──────────────────────────────────────────────────────────────────

  async function handleSave() {
    if (!form.name.trim()) {
      toast.error("Product name is required");
      return;
    }
    if (!form.id.trim()) {
      toast.error("Product ID is required");
      return;
    }

    for (const v of form.variants) {
      if (!v.id.trim() || !v.name.trim()) {
        toast.error("Every size needs an ID and a name");
        return;
      }
      if (!(v.priceUSD > 0)) {
        toast.error(`Size "${v.name || v.id}" needs a USD price above 0`);
        return;
      }
    }
    if (form.variants.length === 0 && !(form.priceUSD > 0)) {
      toast.error("Price USD must be above 0");
      return;
    }

    setSaving(true);
    try {
      const input = formToInput(form);
      if (isEditing) {
        await updateProduct(form.id, input);
      } else {
        await createProduct(form.id.trim(), input);
      }

      toast.success(isEditing ? "Product updated" : "Product created");
      setSheetOpen(false);
      await loadProducts();
    } catch (err: any) {
      toast.error(`Save failed: ${err?.message ?? "Unknown error"}`);
    } finally {
      setSaving(false);
    }
  }

  // ── Delete ────────────────────────────────────────────────────────────────

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteProduct(deleteTarget);
      toast.success("Product deleted");
      setDeleteTarget(null);
      await loadProducts();
    } catch (err: any) {
      toast.error(`Delete failed: ${err?.message ?? "Unknown error"}`);
    } finally {
      setDeleting(false);
    }
  }


  // ── Import catalog from code ──────────────────────────────────────────────

  async function handleImportCatalog() {
    setImportConfirmOpen(false);
    setImporting(true);
    try {
      const result = await importCatalogFromCode();
      if (result.failed > 0) {
        toast.error(
          `Imported ${result.written} products; ${result.failed} failed` +
            (result.errors[0] ? `: ${result.errors[0].message}` : "")
        );
      } else {
        toast.success(`Imported ${result.written} products into Firestore`);
      }
      await loadProducts();
    } catch (err: any) {
      toast.error(`Import failed: ${err?.message ?? "Unknown error"}`);
    } finally {
      setImporting(false);
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen flex flex-col">
      <Navigation />

      <main className="flex-1 bg-gray-50 py-8">
        <div className="max-w-7xl mx-auto px-4">

          {/* Header */}
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <Button
                variant="ghost"
                size="sm"
                className="mb-2 -ml-2"
                onClick={() => setLocation("/admin")}
              >
                <ArrowLeft className="h-4 w-4 mr-1" />
                Back to Admin
              </Button>
              <h1 className="text-3xl font-bold">Product Manager</h1>
              <p className="text-gray-500 text-sm mt-1">
                {products.length} product{products.length !== 1 ? "s" : ""} in catalog
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <Button
                variant="outline"
                onClick={() => setImportConfirmOpen(true)}
                disabled={importing}
              >
                {importing ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Database className="h-4 w-4 mr-2" />
                )}
                Import catalog from code
              </Button>
              <Button
                onClick={openAdd}
                className="bg-brand-gradient text-white"
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Product
              </Button>
            </div>
          </div>

          {/* Search + category filter */}
          <Card className="mb-6">
            <CardContent className="pt-5 pb-4">
              <div className="flex flex-col md:flex-row gap-4">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <Input
                    placeholder="Search by name or description…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>
                <Tabs
                  value={activeCategory}
                  onValueChange={setActiveCategory}
                  className="w-full md:w-auto"
                >
                  <TabsList className="flex-wrap h-auto">
                    <TabsTrigger value="all">All</TabsTrigger>
                    {CATEGORIES.map((cat) => (
                      <TabsTrigger key={cat} value={cat} className="text-xs">
                        {cat}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              </div>
            </CardContent>
          </Card>

          {/* Product table */}
          {loading ? (
            <div className="flex items-center justify-center py-20 text-gray-400">
              <Loader2 className="h-6 w-6 animate-spin mr-2" />
              Loading products…
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-20 text-gray-400">
              {searchQuery || activeCategory !== "all"
                ? "No products match your filters."
                : "No products yet — click Add Product to get started."}
            </div>
          ) : (
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">Image</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Price USD</TableHead>
                    <TableHead>Rating</TableHead>
                    <TableHead>In Stock</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((product) => (
                    <TableRow key={product.id}>
                      <TableCell>
                        {product.image ? (
                          <img
                            src={product.image}
                            alt={product.imageAlt ?? product.name}
                            className="w-12 h-12 object-cover rounded-md border"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-md border bg-gray-100 flex items-center justify-center">
                            <ImageOff className="h-5 w-5 text-gray-300" />
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{product.name}</div>
                        <div className="text-xs text-gray-400">{product.id}</div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          className={`text-xs ${CATEGORY_COLORS[product.category]}`}
                          variant="outline"
                        >
                          {product.category}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatPrices(product)}</TableCell>
                      <TableCell>
                        <span className="text-yellow-500">★</span>{" "}
                        {product.rating.toFixed(1)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={product.in_stock !== false ? "default" : "secondary"}
                          className="text-xs"
                        >
                          {product.in_stock !== false ? "In Stock" : "Out"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEdit(product)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => setDeleteTarget(product.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </div>
      </main>

      <Footer />

      {/* ── Add / Edit Sheet ─────────────────────────────────────────────── */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-xl overflow-y-auto"
        >
          <SheetHeader className="mb-6">
            <SheetTitle>
              {isEditing ? "Edit Product" : "Add New Product"}
            </SheetTitle>
            <SheetDescription>
              {isEditing
                ? "Update the product details below."
                : "Fill in the product information. ID is auto-generated from the name."}
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-5 pb-8">
            {/* Name */}
            <div className="space-y-1.5">
              <Label htmlFor="pm-name">
                Name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="pm-name"
                value={form.name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Bonomarlot"
              />
            </div>

            {/* ID */}
            <div className="space-y-1.5">
              <Label htmlFor="pm-id">
                ID (slug) <span className="text-red-500">*</span>
              </Label>
              <Input
                id="pm-id"
                value={form.id}
                readOnly={isEditing}
                onChange={(e) =>
                  !isEditing && setForm((p) => ({ ...p, id: e.target.value }))
                }
                className={isEditing ? "bg-gray-50 text-gray-500" : ""}
                placeholder="auto-generated-from-name"
              />
              {isEditing && (
                <p className="text-xs text-gray-400">ID cannot be changed after creation.</p>
              )}
            </div>

            {/* Category */}
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select
                value={form.category}
                onValueChange={(v) =>
                  setForm((p) => ({ ...p, category: v as Category }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Description */}
            <div className="space-y-1.5">
              <Label htmlFor="pm-desc">Description</Label>
              <Textarea
                id="pm-desc"
                value={form.description}
                onChange={(e) =>
                  setForm((p) => ({ ...p, description: e.target.value }))
                }
                rows={4}
                placeholder="Full product description…"
              />
            </div>

            {/* Sizes (variants) — these are the prices checkout charges */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Sizes &amp; prices</Label>
                <Button type="button" variant="outline" size="sm" onClick={addVariant}>
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Add size
                </Button>
              </div>
              {form.variants.length === 0 ? (
                <p className="text-xs text-gray-500">
                  Single size — checkout charges the Price USD below. Add sizes
                  (e.g. 20 / 60 capsules) to sell more than one.
                </p>
              ) : (
                <div className="space-y-3">
                  {form.variants.map((v, i) => (
                    <div key={i} className="rounded-md border p-3 space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-xs" htmlFor={`pm-v${i}-name`}>Name</Label>
                          <Input
                            id={`pm-v${i}-name`}
                            value={v.name}
                            onChange={(e) => updateVariant(i, { name: e.target.value })}
                            placeholder="20 Capsules"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs" htmlFor={`pm-v${i}-id`}>ID</Label>
                          <Input
                            id={`pm-v${i}-id`}
                            value={v.id}
                            onChange={(e) =>
                              updateVariant(i, { id: e.target.value.toLowerCase().trim() })
                            }
                            placeholder="20-count"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs" htmlFor={`pm-v${i}-usd`}>Price USD</Label>
                          <Input
                            id={`pm-v${i}-usd`}
                            type="number"
                            step="0.01"
                            min="0"
                            value={v.priceUSD}
                            onChange={(e) =>
                              updateVariant(i, { priceUSD: parseFloat(e.target.value) || 0 })
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs" htmlFor={`pm-v${i}-eur`}>Price EUR</Label>
                          <Input
                            id={`pm-v${i}-eur`}
                            type="number"
                            step="0.01"
                            min="0"
                            value={v.priceEUR}
                            onChange={(e) =>
                              updateVariant(i, { priceEUR: parseFloat(e.target.value) || 0 })
                            }
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Switch
                            id={`pm-v${i}-stock`}
                            checked={v.inStock}
                            onCheckedChange={(checked) => updateVariant(i, { inStock: checked })}
                          />
                          <Label htmlFor={`pm-v${i}-stock`} className="text-xs cursor-pointer">
                            In stock
                          </Label>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-red-600"
                          onClick={() => removeVariant(i)}
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1" />
                          Remove
                        </Button>
                      </div>
                    </div>
                  ))}
                  <p className="text-xs text-gray-500">
                    The size IDs <code>20-count</code> and <code>60-count</code> map to the
                    shop&apos;s 20 / 60 capsule buttons. The listing price is the first size.
                  </p>
                </div>
              )}
            </div>

            {/* Base prices (used when there are no sizes) */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="pm-usd">Price USD</Label>
                <Input
                  id="pm-usd"
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={form.variants.length > 0}
                  value={form.variants.length > 0 ? form.variants[0].priceUSD : form.priceUSD}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      priceUSD: parseFloat(e.target.value) || 0,
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pm-eur">Price EUR</Label>
                <Input
                  id="pm-eur"
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={form.variants.length > 0}
                  value={form.variants.length > 0 ? form.variants[0].priceEUR : form.priceEUR}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      priceEUR: parseFloat(e.target.value) || 0,
                    }))
                  }
                />
              </div>
            </div>

            {/* Rating */}
            <div className="space-y-1.5">
              <Label htmlFor="pm-rating">Rating (0–5)</Label>
              <Input
                id="pm-rating"
                type="number"
                step="0.1"
                min="0"
                max="5"
                value={form.rating}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    rating: parseFloat(e.target.value) || 0,
                  }))
                }
              />
            </div>

            {/* Image */}
            <div className="space-y-1.5">
              <Label htmlFor="pm-image">Image URL</Label>
              <div className="flex gap-2">
                <Input
                  id="pm-image"
                  value={form.image}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, image: e.target.value }))
                  }
                  placeholder="https://… or /products/image.png"
                  className="flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  <span className="ml-1 hidden sm:inline">Upload</span>
                </Button>
              </div>
              {/* Hidden file input */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImageUpload(file);
                  e.target.value = "";
                }}
              />
              {form.image && (
                <img
                  src={form.image}
                  alt="preview"
                  className="mt-2 h-24 w-24 object-cover rounded-md border"
                />
              )}
            </div>

            {/* Image Alt */}
            <div className="space-y-1.5">
              <Label htmlFor="pm-alt">Image Alt Text</Label>
              <Input
                id="pm-alt"
                value={form.imageAlt}
                onChange={(e) =>
                  setForm((p) => ({ ...p, imageAlt: e.target.value }))
                }
                placeholder="Descriptive alt text for accessibility"
              />
            </div>

            {/* Benefits */}
            <div className="space-y-1.5">
              <Label htmlFor="pm-benefits">Benefits (one per line)</Label>
              <Textarea
                id="pm-benefits"
                value={form.benefitsText}
                onChange={(e) =>
                  setForm((p) => ({ ...p, benefitsText: e.target.value }))
                }
                rows={4}
                placeholder={"Supports immune function\nPromotes longevity\nAnti-inflammatory"}
              />
            </div>

            {/* Ingredients */}
            <div className="space-y-1.5">
              <Label htmlFor="pm-ingredients">Ingredients (one per line)</Label>
              <Textarea
                id="pm-ingredients"
                value={form.ingredientsText}
                onChange={(e) =>
                  setForm((p) => ({ ...p, ingredientsText: e.target.value }))
                }
                rows={4}
                placeholder={"Peptide complex\nVitamin C\nZinc"}
              />
            </div>

            {/* Usage */}
            <div className="space-y-1.5">
              <Label htmlFor="pm-usage">Usage Instructions</Label>
              <Textarea
                id="pm-usage"
                value={form.usage}
                onChange={(e) =>
                  setForm((p) => ({ ...p, usage: e.target.value }))
                }
                rows={3}
                placeholder="Take 1 capsule daily with food…"
              />
            </div>

            {/* Series Info */}
            <div className="space-y-1.5">
              <Label htmlFor="pm-series">Series Info</Label>
              <Textarea
                id="pm-series"
                value={form.seriesInfo}
                onChange={(e) =>
                  setForm((p) => ({ ...p, seriesInfo: e.target.value }))
                }
                rows={3}
                placeholder="Part of the Cytomaxes series…"
              />
            </div>

            {/* Authenticity (each shows on the product page only when filled) */}
            <div className="space-y-3 rounded-lg border p-3">
              <div>
                <Label>Authenticity</Label>
                <p className="text-xs text-muted-foreground">
                  Shown to customers only when filled. Leave blank if you don't have the document.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pm-mfr" className="text-xs">Manufacturer (shows "Imported directly from …, St. Petersburg")</Label>
                <Input
                  id="pm-mfr"
                  value={form.manufacturer}
                  onChange={(e) => setForm((p) => ({ ...p, manufacturer: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="pm-lot" className="text-xs">Lot number</Label>
                  <Input
                    id="pm-lot"
                    value={form.lotNumber}
                    onChange={(e) => setForm((p) => ({ ...p, lotNumber: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pm-exp" className="text-xs">Expiry (YYYY-MM or YYYY-MM-DD)</Label>
                  <Input
                    id="pm-exp"
                    value={form.expiryDate}
                    placeholder="YYYY-MM"
                    onChange={(e) => setForm((p) => ({ ...p, expiryDate: e.target.value }))}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pm-coa" className="text-xs">Certificate of analysis URL (https:// or /path)</Label>
                <Input
                  id="pm-coa"
                  value={form.coaUrl}
                  onChange={(e) => setForm((p) => ({ ...p, coaUrl: e.target.value }))}
                />
              </div>
            </div>

            {/* In Stock */}
            <div className="flex items-center gap-3">
              <Switch
                id="pm-stock"
                checked={form.in_stock}
                onCheckedChange={(checked) =>
                  setForm((p) => ({ ...p, in_stock: checked }))
                }
              />
              <Label htmlFor="pm-stock" className="cursor-pointer">
                In Stock
              </Label>
            </div>

            {/* Fulfillment: shopper-facing stock line (shared/fulfillment.ts) */}
            <div className="space-y-1.5">
              <Label className="text-xs">Fulfillment (stock line shown to shoppers)</Label>
              <Select
                value={form.fulfillment}
                onValueChange={(v) => setForm((p) => ({ ...p, fulfillment: v as Fulfillment }))}
              >
                <SelectTrigger data-testid="pm-fulfillment">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FULFILLMENT_VALUES.map((f) => (
                    <SelectItem key={f} value={f}>
                      {FULFILLMENT_ADMIN_LABEL[f]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Save button */}
            <Button
              onClick={handleSave}
              disabled={saving}
              className="w-full bg-brand-gradient text-white"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Saving…
                </>
              ) : isEditing ? (
                "Update Product"
              ) : (
                "Create Product"
              )}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* ── Delete Confirmation ───────────────────────────────────────────── */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete product?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove the product from your catalog. This
              action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
              className="bg-red-600 hover:bg-red-700"
            >
              {deleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Deleting…
                </>
              ) : (
                "Delete"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Import catalog confirm */}
      <AlertDialog open={importConfirmOpen} onOpenChange={setImportConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Import catalog from code?</AlertDialogTitle>
            <AlertDialogDescription>
              This calls a protected server API that upserts every product from
              the site catalog (products.ts) into Firestore via the Admin SDK,
              merging by product ID. You must be signed in with an email listed
              in ADMIN_EMAILS. Firestore-only products are not deleted. Safe to
              run more than once.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={importing}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleImportCatalog} disabled={importing}>
              {importing ? "Importing…" : "Import catalog"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}
