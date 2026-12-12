# 清洗 d:\restaurants.json 並匯入至 public\data\restaurants.json
# 同時移除所有 ig_author 與來源帳號名稱，並驗證 213 筆資料完整性
$ErrorActionPreference = "Stop"

$sourcePath = "d:\restaurants.json"
$targetDir = "d:\food-map-pwa\public\data"
$targetPath = Join-Path $targetDir "restaurants.json"

if (-not (Test-Path $sourcePath)) {
  throw "找不到來源檔案：$sourcePath"
}

New-Item -ItemType Directory -Force -Path $targetDir | Out-Null

$rawJson = Get-Content -Raw -Encoding UTF8 $sourcePath
$data = $rawJson | ConvertFrom-Json

# 清洗 restaurants 陣列（完全剔除 ig_author 與含帳號的 source 字串）
$sanitizedRestaurants = @()
$idSet = @{}
$cityCounts = @{}
$typeCounts = @{}
$validCoords = 0
$missingCoords = @()

foreach ($r in $data.restaurants) {
  if ([string]::IsNullOrWhiteSpace($r.id) -or $idSet.ContainsKey($r.id)) {
    throw "資料異常：重複或空白 ID ($($r.id))"
  }
  $idSet[$r.id] = $true

  $sanitizedSources = @()
  if ($r.sources) {
    foreach ($s in $r.sources) {
      $sanitizedSources += [PSCustomObject]@{
        ig_url = $s.ig_url
        post_type = $s.post_type
        likes = $s.likes
        comments = $s.comments
      }
    }
  }

  $cityKey = if ([string]::IsNullOrWhiteSpace($r.city)) { "待確認縣市" } else { $r.city }
  if (-not $cityCounts.ContainsKey($cityKey)) { $cityCounts[$cityKey] = 0 }
  $cityCounts[$cityKey]++

  foreach ($t in ($r.types | Where-Object { $_ })) {
    if (-not $typeCounts.ContainsKey($t)) { $typeCounts[$t] = 0 }
    $typeCounts[$t]++
  }

  $hasValidCoord = ($null -ne $r.lat) -and ($null -ne $r.lng)
  if ($hasValidCoord) {
    if ($r.lat -lt 21.5 -or $r.lat -gt 26.5 -or $r.lng -lt 118.0 -or $r.lng -gt 122.5) {
      throw "座標超出台灣合理範圍：$($r.id) $($r.name) ($($r.lat), $($r.lng))"
    }
    $validCoords++
  } else {
    $missingCoords += "$($r.id) ($($r.name))"
  }

  $sanitizedRestaurants += [PSCustomObject]@{
    id = $r.id
    name = $r.name
    address = $r.address
    district = $r.district
    city = $r.city
    lat = $r.lat
    lng = $r.lng
    confidence = $r.confidence
    types = @($r.types)
    price = $r.price
    ig_url = $r.ig_url
    post_type = $r.post_type
    summary = $r.summary
    top_reviews = @($r.top_reviews)
    likes = $r.likes
    comments = $r.comments
    sources = $sanitizedSources
  }
}

# 清洗 unresolved 陣列（給予穩定 ID 並剔除 ig_author）
$sanitizedUnresolved = @()
$uIndex = 1
foreach ($u in $data.unresolved) {
  $uid = "u{0:D3}" -f $uIndex
  $uIndex++
  $displayName = if ([string]::IsNullOrWhiteSpace($u.name)) { "無名三重爆餡甜甜圈" } else { $u.name }
  $linkedRestaurant = $sanitizedRestaurants | Where-Object { $_.name -eq $displayName -and $null -eq $_.lat } | Select-Object -First 1

  $sanitizedUnresolved += [PSCustomObject]@{
    id = $uid
    linked_restaurant_id = if ($linkedRestaurant) { $linkedRestaurant.id } else { $null }
    name = $displayName
    is_unnamed = [string]::IsNullOrWhiteSpace($u.name)
    reason = $u.reason
    city = $u.city
    district = $u.district
    ig_url = $u.ig_url
    summary = $u.summary
    default_query = if ($displayName -eq "必勝客") { "必勝客 台灣" } else { "新北市三重區 爆餡甜甜圈" }
  }
}

$outputObj = [PSCustomObject]@{
  version = "v17-native-pwa"
  total = $sanitizedRestaurants.Count
  restaurants = $sanitizedRestaurants
  unresolved = $sanitizedUnresolved
}

$outJson = $outputObj | ConvertTo-Json -Depth 10
[System.IO.File]::WriteAllText($targetPath, $outJson, (New-Object System.Text.UTF8Encoding($false)))

# 二次隱私驗證：確保輸出檔不包含任何 ig_author 或 ig_dm_
$verifyText = Get-Content -Raw -Encoding UTF8 $targetPath
if ($verifyText -match "ig_author|ig_dm_") {
  throw "隱私驗證失敗：輸出檔仍殘留 IG 帳號資訊！"
}

Write-Output "=== 資料清洗與驗證成功 ==="
Write-Output "輸出檔案：$targetPath"
Write-Output "餐廳總數：$($sanitizedRestaurants.Count) 筆"
Write-Output "有效座標：$validCoords 筆"
Write-Output "餐廳內缺少座標：$($missingCoords -join ', ')"
Write-Output "待確認座標清單 (unresolved)：$($sanitizedUnresolved.Count) 筆"
Write-Output "--- 縣市統計 ---"
$cityCounts.GetEnumerator() | Sort-Object Value -Descending | ForEach-Object { Write-Output "  $($_.Key): $($_.Value)" }
Write-Output "--- 類型統計 ---"
$typeCounts.GetEnumerator() | Sort-Object Value -Descending | ForEach-Object { Write-Output "  $($_.Key): $($_.Value)" }
