export type Profile = {
  name: string
  default_model: string
  temperature: number
  max_tokens: number
  system_prompt: string
  daily_limit: number
  favorite_tools: string[]
}
export type Model = {
  id: string
  name: string
  model: string
  api_base: string
  protocol: 'openai' | 'openai_reasoning' | 'anthropic'
  has_key: boolean
  price_input: number | null
  price_output: number | null
  send_usage: boolean
}
export type Tool = {
  id: string
  name: string
  description: string
  category: string
  template: string
  fields: { name: string; options: string[] }[]
  placeholder: string
  example: string
  mode: 'local' | 'ai'
  builtin: boolean
  version: number
}
export type Prompt = {
  id: string
  title: string
  category: string
  body: string
  favorite: boolean
  updated?: string
}
export type Doc = {
  id: string
  name: string
  size: number
  chars: number
  created: string
  source_id: string | null
  source_deleted?: boolean
}
export type Conversation = {
  id: string
  title: string
  pinned: boolean
  updated: string
}
export type Summary = {
  id: string
  title: string
  conversation_id: string | null
  tool_id: string | null
  tool_name: string
  model_id: string
  model_name: string
  created: string
  status: 'running' | 'cancelled' | 'error' | 'success'
  favorite: boolean
  replaces_id: string | null
  peer_id: string | null
  source_id: string | null
  source_deleted?: boolean
}
export type Excerpt = { file_id: string; start: number; end: number }
export type Run = Summary & {
  text: string
  params: Record<string, string>
  output: string
  error: string
  attachments: { id: string; name: string; excerpts?: { start: number; end: number; index: number }[] }[]
  tool_version: number | null
  usage?: {
    latency_ms: number | null
    cost: number | null
    input_tokens: number | null
    output_tokens: number | null
  } | null
}
export type Workspace = {
  profile: Profile
  models: Model[]
  providers: string[]
  tools: Tool[]
  prompts: Prompt[]
  documents: Doc[]
  conversations: Conversation[]
  recent: Summary[]
  secured: boolean
}
export type Input = {
  text: string
  file_ids?: string[]
  excerpts?: Excerpt[]
  model_id: string
  params?: Record<string, string>
  conversation_id?: string
  tool_id?: string
  source_id?: string
  replaces_id?: string
}
export type CompareInput = Pick<Input, 'text' | 'file_ids' | 'source_id'> & {
  model_ids: [string, string]
}
export type Flow = Partial<Input> & { prompt?: Prompt }
export type Feed = { items: Summary[]; total: number }
export type Thread = { conversation: Conversation; runs: Run[] }
type Stats = {
  count: number
  success: number
  external: number
  input: number
  output: number
  cost: number
  unpriced: number
  unmetered: number
  avg_ms: number
}
type Breakdown = (Stats & { name: string })[]
export type Usage = { total: Stats; daily: Breakdown; models: Breakdown; tools: Breakdown }
