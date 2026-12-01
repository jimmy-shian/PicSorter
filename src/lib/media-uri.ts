/**
 * 正規化檔案 URI，確保 Android 能夠正確讀取（修正 file:/ 與缺少的 file:// scheme）。
 */
export function sanitizeFileUri(uri: string): string {
  if (!uri) return '';
  const trimmed = uri.trim();
  if (trimmed.startsWith('file:///')) return trimmed;
  if (trimmed.startsWith('file:/')) return trimmed.replace(/^file:\/+/, 'file:///');
  if (trimmed.startsWith('/')) return `file://${trimmed}`;
  return trimmed;
}

/**
 * 將 assetId 轉為標準 MediaStore content:// URI（若是純數字 ID 自動補足路徑）。
 */
export function toContentUri(assetId: string, mediaType?: 'image' | 'video' | string): string {
  if (assetId.startsWith('content://')) {
    return assetId;
  }
  if (/^\d+$/.test(assetId.trim())) {
    const typeSegment = mediaType === 'video' ? 'video' : 'images';
    return `content://media/external/${typeSegment}/media/${assetId.trim()}`;
  }
  return assetId;
}

/**
 * 使用媒體資產本身的 URI 作為主要來源，檔案路徑作為載入備援。
 * Android 的 Asset.id 是可重新建立 Asset 的 contentUri；避免把可能變動的實體路徑存成主要 URI。
 */
export function resolveUris(
  assetId: string,
  storedUri: string,
  mediaType?: 'image' | 'video' | string,
): { uri: string; fallbackUri?: string } {
  const contentUri = toContentUri(assetId, mediaType);
  const cleanStored = sanitizeFileUri(storedUri);

  // SDK 57 的 Android Asset.id 已是 content:// URI；iOS 使用 Photos 資產 URI。
  // 兩者都以資產識別 URI 為主，getUri() 回傳的位置 URI 留作備援。
  if (contentUri.startsWith('content://') || contentUri.startsWith('ph://')) {
    return {
      uri: contentUri,
      fallbackUri: cleanStored && cleanStored !== contentUri ? cleanStored : undefined,
    };
  }

  // 舊版或非標準 assetId 無法提供資產 URI 時，沿用系統回傳的 URI。
  if (cleanStored) {
    return {
      uri: cleanStored,
      fallbackUri: contentUri && contentUri !== cleanStored ? contentUri : undefined,
    };
  }

  return {
    uri: contentUri,
  };
}

/**
 * 根目錄 DCIM / DICM 判斷：
 * 在三星及 Android 系統中，DCIM 為儲存相片與影片的根目錄（如 /sdcard/DCIM/），
 * 真正的相簿（如 Camera/相機、Screenshots/螢幕截圖 等）位於其內部子資料夾。
 * 若系統 MediaStore 回傳標題為 DCIM 或 DICM 本身，不可將其視為單一相簿資料夾，
 * 否則抓取只會抓到根目錄散落檔案，無法看到內部相簿的全部相片與影片。
 */
export function isRootDcim(title: string | null | undefined): boolean {
  if (!title) return false;
  return /^dci?m$/i.test(title.trim());
}

/**
 * 常見媒體相簿判斷（輔助優先排序用，不再用於過濾阻擋使用者相簿）
 */
const COMMON_MEDIA_ALBUMS =
  /camera|相機|膠卷|screenshot|screen.?shot|screen.?record|螢幕錄影|錄影|截圖|pictures?|照片|圖片|download|下載|video|影片/i;

export function isCommonMediaAlbum(title: string): boolean {
  const trimmed = title.trim();
  if (isRootDcim(trimmed)) return false;
  return COMMON_MEDIA_ALBUMS.test(trimmed);
}
