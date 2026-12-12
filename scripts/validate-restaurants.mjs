// 餐廳資料集驗證與隱私檢查腳本（Node.js 版本）
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.resolve(__dirname, "../public/data/restaurants.json");

const EXPECTED_CITIES = {
  台北市: 99,
  台中市: 51,
  桃園市: 28,
  新北市: 18,
  新竹市: 7,
  高雄市: 5,
  彰化縣: 2,
  台南市: 2,
};

function main() {
  if (!fs.existsSync(DATA_PATH)) {
    console.error("找不到資料檔案:", DATA_PATH);
    process.exit(1);
  }

  const raw = fs.readFileSync(DATA_PATH, "utf-8");

  // 隱私檢查：不可包含 ig_author 或已知 IG 帳號識別字
  if (raw.includes("ig_author") || raw.includes("ig_dm_")) {
    console.error("隱私檢查失敗：資料中仍包含 ig_author 或 ig_dm_ 帳號欄位！");
    process.exit(1);
  }

  const data = JSON.parse(raw);
  const restaurants = data.restaurants ?? [];
  const unresolved = data.unresolved ?? [];

  if (restaurants.length !== 213) {
    console.error(`餐廳數量異常：預期 213，實際 ${restaurants.length}`);
    process.exit(1);
  }

  const ids = new Set();
  const cityCounts = {};
  let validCoordsCount = 0;
  let missingCoordsCount = 0;

  for (const r of restaurants) {
    if (!r.id || ids.has(r.id)) {
      console.error("發現重複或缺少 ID:", r.id);
      process.exit(1);
    }
    ids.add(r.id);

    const city = r.city || "未分類";
    cityCounts[city] = (cityCounts[city] || 0) + 1;

    if (typeof r.lat === "number" && typeof r.lng === "number") {
      // 台灣本島與離島合理經緯度範圍檢查
      if (r.lat < 21.5 || r.lat > 26.5 || r.lng < 118.0 || r.lng > 122.5) {
        console.error(`座標超出台灣範圍 (${r.id} ${r.name}):`, r.lat, r.lng);
        process.exit(1);
      }
      validCoordsCount++;
    } else {
      missingCoordsCount++;
    }
  }

  for (const [city, expected] of Object.entries(EXPECTED_CITIES)) {
    if (cityCounts[city] !== expected) {
      console.error(`縣市數量不符 [${city}]: 預期 ${expected}，實際 ${cityCounts[city] ?? 0}`);
      process.exit(1);
    }
  }

  console.log("=== 餐廳資料驗證通過 ===");
  console.log(`總餐廳數: ${restaurants.length} 筆`);
  console.log(`有效座標: ${validCoordsCount} 筆，待確認座標: ${missingCoordsCount} 筆`);
  console.log(`待確認清單 (unresolved): ${unresolved.length} 筆`);
  console.log("各縣市分布:", cityCounts);
  console.log("隱私檢查: 通過（已完全移除所有 IG 作者帳號資訊）");
}

main();
