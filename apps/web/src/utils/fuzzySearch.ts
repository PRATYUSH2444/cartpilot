import { Product } from '../types';

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[m][n];
}

function tokenMatchScore(token: string, candidates: string[]): number {
  let best = 0;
  const maxDist = token.length >= 7 ? 2 : token.length >= 4 ? 1 : 0;

  for (const cand of candidates) {
    if (!cand) continue;
    if (cand === token) return 100;
    if (cand.startsWith(token)) {
      best = Math.max(best, 85);
      continue;
    }
    if (cand.includes(token)) {
      best = Math.max(best, 65);
      continue;
    }
    if (maxDist > 0 && Math.abs(cand.length - token.length) <= maxDist) {
      const dist = damerauLevenshtein(token, cand);
      if (dist <= maxDist) {
        best = Math.max(best, dist === 1 ? 45 : 30);
      }
    }
  }
  return best;
}

export function searchCatalogProducts(
  products: Product[],
  rawQuery: string,
  limit = 16
): Product[] {
  const clean = rawQuery.toLowerCase().trim();
  if (!clean) return [];

  const queryTokens = clean
    .split(/[\s,./()\-+&]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (queryTokens.length === 0) return [];

  const scored: Array<{ product: Product; score: number }> = [];

  for (const p of products) {
    const hiName =
      p.translations?.hi && p.translations.hi.needsApproval !== true ? p.translations.hi.name : '';
    const guName =
      p.translations?.gu && p.translations.gu.needsApproval !== true ? p.translations.gu.name : '';
    const nameLower = `${p.name} ${hiName} ${guName}`.toLowerCase();
    const aliasText = [...(p.aliases || []), ...(p.searchAliases || [])].join(' ').toLowerCase();
    const metaText = `${p.brand || ''} ${p.subCategory || ''} ${p.category || ''}`.toLowerCase();

    if (
      p.name.toLowerCase() === clean ||
      hiName.toLowerCase() === clean ||
      guName.toLowerCase() === clean
    ) {
      scored.push({ product: p, score: 300 });
      continue;
    }

    const nameWords = nameLower.split(/[\s,./()\-+&]+/).filter(Boolean);
    const aliasWords = aliasText.split(/[\s,./()\-+&]+/).filter(Boolean);
    const metaWords = metaText.split(/[\s,./()\-+&]+/).filter(Boolean);

    let totalScore = 0;
    let matchedTokens = 0;

    for (const qt of queryTokens) {
      const nameScore = tokenMatchScore(qt, nameWords);
      const aliasScore = tokenMatchScore(qt, aliasWords) * 0.9;
      const metaScore = tokenMatchScore(qt, metaWords) * 0.6;
      const best = Math.max(nameScore, aliasScore, metaScore);
      if (best > 0) {
        matchedTokens += 1;
        totalScore += best;
      }
    }

    if (matchedTokens === queryTokens.length) {
      if (nameLower.includes(clean)) totalScore += 60;
      if (p.availableStock > 0) totalScore += 10;
      scored.push({ product: p, score: totalScore });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.product);
}

function normalizeProductBase(name: string): string {
  return name
    .replace(/\([^)]*\)/g, '')
    .replace(/\b\d+\s*(g|kg|ml|l|pcs?|pack)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function findProductVariants(product: Product, allProducts: Product[]): Product[] {
  const base = normalizeProductBase(product.name);
  if (!base) return [product];

  const siblings = allProducts.filter((p) => {
    const candidateBase = normalizeProductBase(p.name);
    return (
      candidateBase === base ||
      (candidateBase.length > 5 &&
        (candidateBase.includes(base) || base.includes(candidateBase)) &&
        p.category === product.category)
    );
  });

  const unique = new Map<string, Product>();
  for (const s of [product, ...siblings]) {
    unique.set(s._id, s);
  }
  return Array.from(unique.values()).sort((a, b) => a.pricePaise - b.pricePaise);
}

export function findSimilarProducts(
  product: Product,
  allProducts: Product[],
  limit = 6
): Product[] {
  const variants = new Set(findProductVariants(product, allProducts).map((v) => v._id));
  return allProducts
    .filter((p) => !variants.has(p._id) && p.category === product.category && p.availableStock > 0)
    .slice(0, limit);
}
