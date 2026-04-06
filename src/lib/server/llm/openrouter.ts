// OpenRouter API client with tool calling support
// Calls LLM with timeout, temperature clamping, and structured results
import type { UnitLlmConfig } from '$lib/types/game.js';
import { DEFAULT_TURN_TIMEOUT_MS } from '$lib/types/game.js';
import type { ToolDefinition } from './toolHandler.js';

type Message = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string | null; tool_calls?: ToolCallRaw[]; tool_call_id?: string };

type ToolCallRaw = {
	readonly id: string;
	readonly type: 'function';
	readonly function: { readonly name: string; readonly arguments: string };
};

export type LlmCallResult =
	| {
		readonly response: string;
		readonly reasoning?: string;
		readonly responseTimeMs: number;
		readonly tokensUsed: number;
		readonly reasoningTokens?: number;
		readonly model: string;
		readonly toolCalls?: ToolCallRaw[];
	}
	| {
		readonly error: 'timeout' | 'api_error' | 'parse_error';
		readonly timeout: boolean;
		readonly responseTimeMs: number;
		readonly model: string;
	};

const MAX_TACTICAL_TEMP = 0.5;

export async function callOpenRouter(
	apiKey: string,
	messages: Message[],
	config: UnitLlmConfig,
	timeoutMs: number = DEFAULT_TURN_TIMEOUT_MS,
	tools?: ToolDefinition[]
): Promise<LlmCallResult> {
	const startTime = Date.now();
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), timeoutMs);

	try {
		const body: Record<string, unknown> = {
			model: config.model,
			messages
		};

		if (config.reasoningEffort && config.reasoningEffort !== 'none') {
			body.reasoning = { effort: config.reasoningEffort };
			// Don't send temperature or max_tokens — provider manages these for reasoning models
		} else {
			body.temperature = Math.min(Math.max(config.temperature, 0), MAX_TACTICAL_TEMP);
			body.max_tokens = config.maxTokens;
		}

		if (tools?.length) body.tools = tools;

		const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${apiKey}`,
				'Content-Type': 'application/json',
				'HTTP-Referer': 'https://eval.bet',
				'X-Title': 'Eval Arena'
			},
			body: JSON.stringify(body),
			signal: controller.signal
		});

		clearTimeout(timeout);

		if (!response.ok) {
			console.error(`OpenRouter API error (${response.status}): ${await response.text().catch(() => 'Unknown')}`);
			return { error: 'api_error', timeout: false, responseTimeMs: Date.now() - startTime, model: config.model };
		}

		const data = await response.json();
		const choice = data?.choices?.[0]?.message;
		const toolCalls = choice?.tool_calls as ToolCallRaw[] | undefined;
		const nativeReasoning = typeof choice?.reasoning === 'string' ? choice.reasoning : undefined;
		const reasoningTokens = typeof data?.usage?.reasoning_tokens === 'number'
			? data.usage.reasoning_tokens : undefined;

		if (toolCalls?.length) {
			return {
				response: choice.content ?? '',
				reasoning: nativeReasoning,
				responseTimeMs: Date.now() - startTime,
				tokensUsed: data?.usage?.total_tokens ?? 0,
				reasoningTokens,
				model: config.model,
				toolCalls
			};
		}

		if (typeof choice?.content !== 'string') {
			return { error: 'parse_error', timeout: false, responseTimeMs: Date.now() - startTime, model: config.model };
		}

		return {
			response: choice.content,
			reasoning: nativeReasoning,
			responseTimeMs: Date.now() - startTime,
			tokensUsed: data?.usage?.total_tokens ?? 0,
			reasoningTokens,
			model: config.model
		};
	} catch (err) {
		clearTimeout(timeout);
		if (err instanceof DOMException && err.name === 'AbortError') {
			return { error: 'timeout', timeout: true, responseTimeMs: Date.now() - startTime, model: config.model };
		}
		console.error('OpenRouter call failed:', err);
		return { error: 'api_error', timeout: false, responseTimeMs: Date.now() - startTime, model: config.model };
	}
}
