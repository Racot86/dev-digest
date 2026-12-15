import YAML from 'yaml';
import { AgentManifest, type AgentManifestInput } from '@devdigest/shared';

export interface ManifestAgent {
  name: string;
  provider: 'openai' | 'anthropic' | 'openrouter';
  model: string;
  systemPrompt: string;
  strategy: 'single-pass' | 'map-reduce' | 'auto';
  ciFailOn: 'never' | 'critical' | 'warning' | 'any';
  version: number;
}

export interface BuiltManifest {
  yaml: string;
  notices: string[];
}

/**
 * Serialise the agent contract the runner reads. CI only speaks OpenRouter, so a
 * model of another provider becomes `<provider>/<model>` (AC-11). Key order is
 * fixed so the output is deterministic; the result is re-validated (AC-9).
 */
export function buildManifest(agent: ManifestAgent, skillSlugs: readonly string[]): BuiltManifest {
  const notices: string[] = [];
  let model = agent.model;
  if (agent.provider !== 'openrouter' && !model.includes('/')) {
    model = `${agent.provider}/${model}`;
    notices.push(
      `CI runs through OpenRouter: the model is exported as "${model}" (agent provider: ${agent.provider}).`,
    );
  }
  const manifest: AgentManifestInput = {
    name: agent.name,
    provider: 'openrouter',
    model,
    system_prompt: agent.systemPrompt,
    skills: [...skillSlugs],
    strategy: agent.strategy,
    ci_fail_on: agent.ciFailOn,
    version: agent.version,
  };
  const yaml = YAML.stringify(manifest, { lineWidth: 0 });
  AgentManifest.parse(YAML.parse(yaml));
  return { yaml, notices };
}
