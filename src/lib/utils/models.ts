export const FREE_MODEL = 'google/gemini-2.5-flash-lite';

export const REASONING_CAPABLE_MODELS: ReadonlySet<string> = new Set([
	'deepseek/deepseek-r1',
	'openai/o4-mini',
	'openai/o3-mini',
	'google/gemini-2.5-flash'
]);

export const REASONING_EFFORT_OPTIONS: readonly { value: string; label: string }[] = [
	{ value: 'off', label: 'Off' },
	{ value: 'low', label: 'Low' },
	{ value: 'medium', label: 'Medium' },
	{ value: 'high', label: 'High' },
	{ value: 'xhigh', label: 'Max' }
];
