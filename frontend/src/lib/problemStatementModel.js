const DOMAINS = {
  Healthcare: ['health', 'patient', 'disease', 'clinic', 'medical', 'diagnosis', 'hospital', 'medicine'],
  Agriculture: ['farmer', 'crop', 'farm', 'soil', 'irrigation', 'agriculture', 'harvest', 'pest'],
  Education: ['student', 'school', 'learning', 'teacher', 'classroom', 'education', 'course', 'exam'],
  Environment: ['pollution', 'waste', 'climate', 'water', 'energy', 'environment', 'recycling', 'emission'],
  Transportation: ['traffic', 'road', 'vehicle', 'transit', 'transport', 'route', 'mobility', 'bus'],
}

const TEMPLATES = [
  'Build a digital platform to improve {a} and {b} services.',
  'Use data to help communities manage {a}, {b}, and {c}.',
  'Create a mobile solution for {a} with better {b} support.',
  'Design a system that connects people with {a} and {b} resources.',
  'Develop an accessible tool to monitor {a}, {b}, and {c}.',
]

const VOCABULARY = [...new Set(Object.values(DOMAINS).flat())]
const LABELS = Object.keys(DOMAINS)
const HIDDEN_UNITS = 12
const EPOCHS = 100

export function extractProblemStatements(text) {
  const lines = text
    .split(/\r?\n/)
    .flatMap(line => line.split(/(?=\b\d+[.):]\s+)/))
    .map(line => line.trim())
    .filter(line => line && !/^Problem statements extracted from image\b/i.test(line))
  const listMarker = /^(?:\d+[.):]|[-*•])\s+/

  if (!lines.some(line => listMarker.test(line))) {
    return text
      .split(/\r?\n/)
      .filter(line => !/^Problem statements extracted from image\b/i.test(line.trim()))
      .join('\n')
      .split(/\n\s*\n/)
      .map(part => part.trim())
      .filter(Boolean)
  }

  const statements = []
  lines.forEach(line => {
    if (listMarker.test(line)) {
      statements.push(line.replace(listMarker, '').trim())
    } else if (statements.length > 0) {
      statements[statements.length - 1] = `${statements[statements.length - 1]} ${line}`
    } else {
      statements.push(line)
    }
  })
  return statements.filter(Boolean)
}

function seededRandom(seed) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

function vectorize(text) {
  const words = (text.toLowerCase().match(/[a-z]+/g) || [])
  const normalizedWords = new Set(words.map(word => {
    if (word.endsWith('ies')) return `${word.slice(0, -3)}y`
    if (word.endsWith('s') && word.length > 3) return word.slice(0, -1)
    return word
  }))
  const wordSet = new Set(words)
  return VOCABULARY.map(word => Number(wordSet.has(word) || normalizedWords.has(word)))
}

function makeDataset() {
  const random = seededRandom(2026)
  const samples = []

  LABELS.forEach((label, labelIndex) => {
    const terms = DOMAINS[label]
    for (let i = 0; i < 40; i += 1) {
      const chosen = []
      while (chosen.length < 3) {
        const term = terms[Math.floor(random() * terms.length)]
        if (!chosen.includes(term)) chosen.push(term)
      }
      const template = TEMPLATES[Math.floor(random() * TEMPLATES.length)]
      const text = template
        .replace('{a}', chosen[0])
        .replace('{b}', chosen[1])
        .replace('{c}', chosen[2])
      samples.push({ input: vectorize(text), label: labelIndex })
    }
  })

  return samples
}

function createNetwork(random) {
  const limit = 0.15
  return {
    w1: Array.from({ length: VOCABULARY.length }, () =>
      Array.from({ length: HIDDEN_UNITS }, () => (random() * 2 - 1) * limit)),
    b1: Array(HIDDEN_UNITS).fill(0),
    w2: Array.from({ length: HIDDEN_UNITS }, () =>
      Array.from({ length: LABELS.length }, () => (random() * 2 - 1) * limit)),
    b2: Array(LABELS.length).fill(0),
  }
}

function forward(input, network) {
  const hidden = network.b1.map((bias, unit) => Math.max(
    0,
    bias + input.reduce((sum, value, feature) => sum + value * network.w1[feature][unit], 0),
  ))
  const logits = network.b2.map((bias, label) =>
    bias + hidden.reduce((sum, value, unit) => sum + value * network.w2[unit][label], 0))
  const maxLogit = Math.max(...logits)
  const exponentials = logits.map(value => Math.exp(value - maxLogit))
  const total = exponentials.reduce((sum, value) => sum + value, 0)
  return { hidden, probabilities: exponentials.map(value => value / total) }
}

function train(network, samples, random) {
  const learningRate = 0.08
  const lossHistory = []

  for (let epoch = 0; epoch < EPOCHS; epoch += 1) {
    const shuffled = [...samples]
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random() * (index + 1))
      const current = shuffled[index]
      shuffled[index] = shuffled[swapIndex]
      shuffled[swapIndex] = current
    }
    let epochLoss = 0

    shuffled.forEach(({ input, label }) => {
      const { hidden, probabilities } = forward(input, network)
      epochLoss += -Math.log(Math.max(probabilities[label], 1e-12))
      const outputGradient = probabilities.map((value, index) => value - Number(index === label))
      const hiddenGradient = network.b1.map((_, unit) => {
        const gradient = outputGradient.reduce(
          (sum, value, index) => sum + value * network.w2[unit][index],
          0,
        )
        return hidden[unit] > 0 ? gradient : 0
      })

      network.w2.forEach((weights, unit) => {
        weights.forEach((weight, index) => {
          network.w2[unit][index] = weight - learningRate * hidden[unit] * outputGradient[index]
        })
      })
      network.b2 = network.b2.map((bias, index) => bias - learningRate * outputGradient[index])

      network.w1.forEach((weights, feature) => {
        weights.forEach((weight, unit) => {
          network.w1[feature][unit] = weight - learningRate * input[feature] * hiddenGradient[unit]
        })
      })
      network.b1 = network.b1.map((bias, unit) => bias - learningRate * hiddenGradient[unit])
    })
    lossHistory.push(epochLoss / shuffled.length)
  }
  return lossHistory
}

export function trainProblemStatementModel() {
  const random = seededRandom(42)
  const allSamples = makeDataset()
  const training = []
  const testing = []

  LABELS.forEach((_, label) => {
    const classSamples = allSamples.filter(sample => sample.label === label)
    classSamples.forEach((sample, index) => {
      (index % 5 === 0 ? testing : training).push(sample)
    })
  })

  const network = createNetwork(random)
  const lossHistory = train(network, training, random)

  const correct = testing.filter(({ input, label }) => {
    const probabilities = forward(input, network).probabilities
    return probabilities.indexOf(Math.max(...probabilities)) === label
  }).length

  return {
    network,
    accuracy: correct / testing.length,
    initialLoss: lossHistory[0],
    finalLoss: lossHistory[lossHistory.length - 1],
    sampleCount: allSamples.length,
    trainingCount: training.length,
    testCount: testing.length,
  }
}

export function classifyProblemStatementDomain(text, network) {
  const input = vectorize(text)
  const matchedFeatures = VOCABULARY.filter((word, index) => input[index] === 1)
  if (matchedFeatures.length === 0) {
    return {
      label: null,
      confidence: 0,
      matchedFeatures,
      probabilities: Object.fromEntries(LABELS.map(label => [label, 0])),
    }
  }

  const probabilities = forward(input, network).probabilities
  const bestIndex = probabilities.indexOf(Math.max(...probabilities))
  return {
    label: LABELS[bestIndex],
    confidence: probabilities[bestIndex],
    matchedFeatures,
    probabilities: Object.fromEntries(LABELS.map((label, index) => [label, probabilities[index]])),
  }
}

export function rankStatementsForDomain(statements, network, domain) {
  const domainFeatures = DOMAINS[domain] || []
  return statements
    .map((statement, index) => {
      const prediction = classifyProblemStatementDomain(statement, network)
      return {
        statement,
        index,
        score: prediction.probabilities[domain] || 0,
        matchedDomainFeatures: prediction.matchedFeatures.filter(feature => domainFeatures.includes(feature)),
      }
    })
    .sort((left, right) => right.score - left.score || left.index - right.index)
}

export const STATEMENT_MODEL_INFO = {
  inputFeatures: VOCABULARY.length,
  hiddenUnits: HIDDEN_UNITS,
  outputClasses: LABELS.length,
  epochs: EPOCHS,
  labels: LABELS,
}
