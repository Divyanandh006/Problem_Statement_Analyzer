function normalizeStatement(value) {
  return String(value || '')
    .normalize('NFKC')
    .replace(/\(\s*PS\s*#?\s*\d+\s*\)/gi, ' ')
    .replace(/\bPS\s*#\s*\d+\b/gi, ' ')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export function deduplicateRankingRows(rows, statementColumn, totalColumn) {
  const positions = new Map()
  const uniqueRows = []

  rows.forEach(row => {
    const key = normalizeStatement(row[statementColumn])
    if (!key) {
      uniqueRows.push(row)
      return
    }

    const existingIndex = positions.get(key)
    if (existingIndex === undefined) {
      positions.set(key, uniqueRows.length)
      uniqueRows.push(row)
      return
    }

    const newScore = Number.parseInt(row[totalColumn], 10) || 0
    const existingScore = Number.parseInt(uniqueRows[existingIndex][totalColumn], 10) || 0
    if (newScore > existingScore) uniqueRows[existingIndex] = row
  })

  return uniqueRows
}

export function deduplicateRecommendations(items) {
  const seen = new Set()
  return items.filter(item => {
    const key = normalizeStatement(item.title)
    if (!key) return true
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
