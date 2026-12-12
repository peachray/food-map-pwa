// 自動從上層 ../restaurants.json 清洗並產生 public/data/restaurants.json（移除所有 IG 作者與來源帳號）
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const SOURCE_CANDIDATES = [
  path.resolve(PROJECT_ROOT, "../restaurants.json"),
  path.resolve(PROJECT_ROOT, "data/restaurants.raw.json"),
];
const TARGET_PATH = path.resolve(PROJECT_ROOT, "public/data/restaurants.json");

function main() {
  const sourcePath = SOURCE_CANDIDATES.find((p) => fs.existsSync(p));
  if (!sourcePath) {
    if (fs.existsSync(TARGET_PATH)) {
      console.log("[prepare-data] 已存在清洗後的資料檔:", TARGET_PATH);
      return;
    }
    console.error("[prepare-data] 找不到來源 restaurants.json，請確認檔案位於 d:\\restaurants.json");
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(sourcePath, "utf-8"));
  const restaurants = (raw.restaurants ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    address: r.address ?? null,
    district: r.district ?? null,
    city: r.city ?? null,
    lat: typeof r.lat === "number" ? r.lat : null,
    lng: typeof r.lng === "number" ? r.lng : null,
    confidence: r.confidence ?? "medium",
    types: Array.isArray(r.types) && r.types.length > 0 ? r.types : ["其他"],
    price: r.price ?? null,
    ig_url: r.ig_url ?? null,
    post_type: r.post_type ?? null,
    summary: r.summary ?? "",
    top_reviews: Array.isArray(r.top_reviews) ? r.top_reviews : [],
    likes: typeof r.likes === "number" ? r.likes : null,
    comments: typeof r.comments === "number" ? r.comments : null,
    // 嚴格遵守隱私規範：完全移除 ig_author、source（含 IG 帳號名稱）與 media_id
    sources: Array.isArray(r.sources)
      ? r.sources.map((s) => ({
          ig_url: s.ig_url ?? null,
          post_type: s.post_type ?? null,
          likes: typeof s.likes === "number" ? s.likes : null,
          comments: typeof s.comments === "number" ? s.comments : null,
        }))
      : [],
  }));

  const unresolved = (raw.unresolved ?? []).map((u, idx) => {
    const displayName = u.name && String(u.name).trim() ? String(u.name).trim() : "無名三重爆餡甜甜圈";
    const linked = restaurants.find((r) => r.name === displayName && r.lat === null);
    return {
      id: `u${String(idx + 1).padStart(3, "0")}`,
      linked_restaurant_id: linked ? linked.id : null,
      name: displayName,
      is_unnamed: !u.name,
      reason: u.reason ?? "缺少確切地址或座標",
      city: u.city ?? null,
      district: u.district ?? null,
      ig_url: u.ig_url ?? null,
      summary: u.summary ?? "",
      default_query: displayName === "必勝客" ? "必勝客 台灣" : "新北市三重區 爆餡甜甜圈",
    };
  });

  const payload = {
    version: "v17-native-pwa",
    total: restaurants.length,
    restaurants,
    unresolved,
  };

  const outJson = JSON.stringify(payload, null, 2);
  if (outJson.includes("ig_author") || outJson.includes("ig_dm_")) {
    throw new Error("隱私驗證失敗：清洗後資料仍包含 IG 作者或帳號資訊");
  }

  fs.mkdirSync(path.dirname(TARGET_PATH), { recursive: true });
  fs.writeFileSync(TARGET_PATH, outJson, "utf-8");
  console.log(`[prepare-data] 已產出清洗後資料：${restaurants.length} 間餐廳、${unresolved.length} 筆待確認座標`);
}

main();
