export type Ridge = { center: number[]; scale: number[]; weights: number[][]; bias: number[] };

export function predict(model: Ridge, features: number[]) {
  if (features.length !== model.center.length) throw new Error("Unexpected model input length");
  const scores = [...model.bias];
  features.forEach((value, i) => {
    const scaled = (value - model.center[i]) / model.scale[i];
    scores.forEach((_, j) => { scores[j] += scaled * model.weights[i][j]; });
  });
  return scores;
}

export function selectCoachSource(model: { vocabulary: string[]; classes: string[]; ridge: Ridge }, question: string) {
  const counts = new Map<string, number>();
  for (const word of question.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  const features = model.vocabulary.map(word => counts.get(word) ?? 0);
  const matchedTokens = features.reduce((a, b) => a + b, 0);
  if (matchedTokens === 0) return { reference: "no_reference", matchedTokens };
  const scores = predict(model.ridge, features);
  return { reference: model.classes[scores.indexOf(Math.max(...scores))], matchedTokens };
}
