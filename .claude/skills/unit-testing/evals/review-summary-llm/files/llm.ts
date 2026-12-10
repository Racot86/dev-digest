export interface CompletionRequest {
  model: string;
  system: string;
  prompt: string;
}

export interface LLMProvider {
  complete(req: CompletionRequest): Promise<{ text: string; tokensIn: number; tokensOut: number }>;
}
