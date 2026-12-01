import {
  Album,
  Asset,
  AssetField,
  MediaType,
  Query,
  getPermissionsAsync,
  requestPermissionsAsync,
  type PermissionResponse,
} from 'expo-media-library';
import { getAssetsAsync as getLegacyAssetsAsync, MediaType as LegacyMediaType } from 'expo-media-library/legacy';
import i18n from '@/i18n';
import type { ClassifyItem, SortOrder, SourceAlbum, TargetAlbum } from '@/types';
import { isRootDcim, resolveUris } from './media-uri';

/** 系統智慧相簿（不可作為分類目標）：最近刪除/垃圾桶/已隱藏等，加入會失敗 */
const NON_WRITABLE_TARGET = /最近刪除|recently deleted|垃圾桶|^trash$|已隱藏|^hidden$|已封存/i;
/** 純語音/錄音/音樂資料夾，若沒有照片/影片才排除 */
const AUDIO_ONLY_FOLDER = /voice|recorder|music|錄音|音樂|audio|播客|podcast/i;

const PAGE_SIZE = 30;

export async function ensureReadPermission(): Promise<PermissionResponse> {
  const current = await getPermissionsAsync();
  if (current.granted || current.accessPrivileges === 'limited') return current;
  return requestPermissionsAsync();
}

export function isLimitedAccess(resp: PermissionResponse | null): boolean {
  return resp?.accessPrivileges === 'limited';
}

/** 單一相簿是否至少含一張照片或影片；失敗時 fail-open（保留），避免整列消失 */
export async function albumHasMedia(albumId: string): Promise<boolean> {
  try {
    const assets = await new Query()
      .album(new Album(albumId))
      .within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
      .limit(1)
      .exe();
    return assets.length > 0;
  } catch {
    return true;
  }
}
export const albumHasImages = albumHasMedia;

/** 頂部來源相簿清單：「所有相片與影片」+ 系統/使用者相簿（包含 DCIM 內全部子資料夾與媒體相簿） */
export async function listSourceAlbums(_showAll?: boolean): Promise<SourceAlbum[]> {
  const albums = await Album.getAll();
  const withTitles = await Promise.all(
    albums.map(async (album) => {
      try {
        const title = await album.getTitle();
        return { album, title };
      } catch {
        return null;
      }
    }),
  );
  // 「所有相片與影片」放在首位，代表全機與 DCIM 內全部相片與影片
  const out: SourceAlbum[] = [{ id: null, title: i18n.t('session.defaultSource') }];
  const candidates = (withTitles.filter((x) => x !== null) as { album: Album; title: string }[]).filter(
    ({ title }) => {
      const trimmed = title.trim();
      return trimmed.length > 0 && !isRootDcim(trimmed);
    },
  );
  const checks = await Promise.all(
    candidates.map(async ({ album, title }) => {
      const trimmed = title.trim();
      // 純語音/錄音/音樂資料夾若沒有照片/影片才排除，其餘相簿一律保留
      if (AUDIO_ONLY_FOLDER.test(trimmed)) {
        const keep = await albumHasMedia(album.id);
        if (!keep) return null;
      }
      return { id: album.id, title: trimmed };
    }),
  );
  for (const c of checks) {
    if (c) out.push(c);
  }
  // 常見來源優先：相機、螢幕截圖、螢幕錄影、圖片、下載等，其餘依名稱排序（如 DCIM 內全部使用者相簿）
  const priority = [
    '相機',
    'Camera',
    '相機膠卷',
    '螢幕截圖',
    'Screenshots',
    'Screens',
    '截圖',
    '螢幕錄影',
    'Screen recordings',
    'Videos',
    '影片',
    'Pictures',
    '照片',
    '圖片',
    'Download',
    '下載',
  ];
  out.sort((a, b) => {
    if (a.id === null) return -1;
    if (b.id === null) return 1;
    const ai = priority.findIndex((p) => a.title.toLowerCase().includes(p.toLowerCase()));
    const bi = priority.findIndex((p) => b.title.toLowerCase().includes(p.toLowerCase()));
    if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    return a.title.localeCompare(b.title, 'zh-Hant');
  });
  return out;
}

/** 下滑查看用：這張照片目前被系統放在哪些相簿裡（Android 通常只有一個） */
export async function getAssetAlbumTitles(assetId: string): Promise<string[]> {
  try {
    const asset = new Asset(assetId);
    const albums = await asset.getAlbums();
    const titles = await Promise.all(
      albums.map(async (a) => {
        try {
          return await a.getTitle();
        } catch {
          return null;
        }
      }),
    );
    // 排除 DCIM 根目錄本身
    return titles.filter((t): t is string => !!t && t.trim().length > 0 && !isRootDcim(t));
  } catch {
    return [];
  }
}

/** 底部目標相簿：排除目前來源相簿本身與 DCIM 根目錄，包含手機中所有相簿（DCIM 內子資料夾與使用者相簿） */
export async function listTargetAlbums(
  excludeAlbumId: string | null,
  _showAll?: boolean,
): Promise<TargetAlbum[]> {
  const albums = await Album.getAll();
  const withTitles = await Promise.all(
    albums.map(async (album) => {
      try {
        if (excludeAlbumId !== null && album.id === excludeAlbumId) return null;
        const title = await album.getTitle();
        return { album, title };
      } catch {
        return null;
      }
    }),
  );
  const candidates = (withTitles.filter((x) => x !== null) as { album: Album; title: string }[]).filter(
    ({ title }) => {
      const trimmed = title.trim();
      return (
        trimmed.length > 0 &&
        !isRootDcim(trimmed) && // 排除 DCIM 根目錄本身
        !NON_WRITABLE_TARGET.test(trimmed)
      );
    },
  );
  const checks = await Promise.all(
    candidates.map(async ({ album, title }) => {
      const trimmed = title.trim();
      // 只有明確是純音訊資料夾才排除，其餘相簿一律保留
      if (AUDIO_ONLY_FOLDER.test(trimmed)) {
        const keep = await albumHasMedia(album.id);
        if (!keep) return null;
      }
      return { id: album.id, title: trimmed };
    }),
  );
  const out: TargetAlbum[] = [];
  for (const c of checks) {
    if (c) out.push(c);
  }
  return out;
}

export interface PhotoPage {
  items: ClassifyItem[];
  hasMore: boolean;
  /** 原始查得的素材數（含因無法解析 URI 而略過者）；offset 累加需用此值，否則會重疊產生重複照片 */
  fetched: number;
}

/** 取得目前來源相簿的照片與影片估算總數，只讀取一筆資產以取得系統回報的計數。 */
export async function getPhotoCount(source: SourceAlbum): Promise<number> {
  const result = await getLegacyAssetsAsync({
    first: 1,
    mediaType: [LegacyMediaType.photo, LegacyMediaType.video],
    ...(source.id === null ? {} : { album: source.id }),
  });
  return result.totalCount;
}

async function readAssetItem(asset: Asset, sourceIndex?: number): Promise<ClassifyItem | null> {
  const [storedUri, width, height, creationTime, mediaType, duration] = await Promise.all([
    asset.getUri().catch(() => ''),
    asset.getWidth().catch(() => 0),
    asset.getHeight().catch(() => 0),
    asset.getCreationTime().catch(() => null),
    asset.getMediaType().catch(() => MediaType.IMAGE),
    asset.getDuration().catch(() => 0),
  ]);
  const isVideo = mediaType === MediaType.VIDEO;
  const { uri, fallbackUri } = resolveUris(asset.id, storedUri, isVideo ? 'video' : 'image');
  if (!uri) return null;
  return {
    assetId: asset.id,
    uri,
    fallbackUri,
    ...(sourceIndex !== undefined ? { sourceIndex } : {}),
    width,
    height,
    creationTime,
    mediaType: isVideo ? 'video' : 'image',
    duration: duration ?? 0,
  };
}

/**
 * 分頁讀取相片與影片。SDK 57 新 API 以 Query + orderBy 取代舊 getAssetsAsync。
 * 注意：offset 需由呼叫端累加；已分類過的 assetId 由 session 層過濾。
 */
export async function getPhotoPage(
  source: SourceAlbum,
  offset: number,
  sortOrder: SortOrder,
  limit: number = PAGE_SIZE,
): Promise<PhotoPage> {
  let query = new Query()
    .within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
    .orderBy({ key: AssetField.CREATION_TIME, ascending: sortOrder === 'oldest' })
    .limit(limit)
    .offset(offset);

  if (source.id !== null) {
    query = query.album(new Album(source.id));
  }
  const assets: Asset[] = await query.exe();
  const items: ClassifyItem[] = [];
  for (let sourceIndex = 0; sourceIndex < assets.length; sourceIndex += 1) {
    const item = await readAssetItem(assets[sourceIndex], sourceIndex);
    if (item) items.push(item);
  }
  return { items, hasMore: assets.length >= limit, fetched: assets.length };
}

/**
 * 依系統識別碼取回單張（P3 撤銷恢復用：被撤銷的照片可能不在目前 queue）。
 * 讀不到（如系統中已刪除）回傳 null，呼叫端應視為單純取消決定。
 */
export async function getItemById(assetId: string): Promise<ClassifyItem | null> {
  try {
    return await readAssetItem(new Asset(assetId));
  } catch {
    return null;
  }
}
