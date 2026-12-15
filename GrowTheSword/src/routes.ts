/** 하단 탭 = 라우트. 경로는 /forge, /trade, /shop, /rank, /raid */
export const PAGES = [
  { id: 'forge', label: '강화' },
  { id: 'trade', label: '거래' },
  { id: 'shop', label: '상점' },
  { id: 'rank', label: '랭킹' },
  { id: 'raid', label: '레이드' },
] as const;

export type PageId = (typeof PAGES)[number]['id'];

export const DEFAULT_PAGE: PageId = 'forge';

export const isPageId = (v: string | undefined): v is PageId =>
  PAGES.some((p) => p.id === v);
