export type NodeContentType = 'text' | 'voice' | 'image' | 'quote'
export type IdeaStatus = 'growing' | 'done'
export type ProjectStatus = 'active' | 'done'
export type ProjectKind = 'single' | 'book'
export type ProjectGenre = 'nonfiction' | 'fiction'
export type ChatRole = 'sparring' | 'researcher' | 'editor'
export type InputRole = 'user' | 'assistant'
export type ContainerType = 'idea' | 'project'

export interface IdeaNode {
  id: string
  user_id: string
  content: string | null
  content_type: NodeContentType
  image_url: string | null
  image_transcript?: string | null
  promoted: boolean
  // Which workspace's Dump this node belongs to.
  genre?: ProjectGenre
  created_at: string
}

export interface Idea {
  id: string
  user_id: string
  title: string | null
  synthesis: string | null   // repurposed as the post body (your rewrite)
  platform: string | null    // optional target platform for the char counter
  status: IdeaStatus
  source_node_ids: string[]
  created_at: string
  completed_at: string | null
}

export interface Input {
  id: string
  idea_id: string | null
  project_id?: string | null
  user_id: string
  content: string
  role: InputRole
  is_note?: boolean
  is_section?: boolean
  // Book-level open point — a question/uncertainty/TODO with no
  // chapter yet. Lives alongside Book Dump notes, distinguished
  // by this flag.
  is_open_point?: boolean
  starred?: boolean
  image_transcript?: string | null
  mirror_source_id?: string | null
  outline_order?: number | null
  used?: boolean
  chat_role?: ChatRole | null
  created_at: string
}

export interface Project {
  id: string
  user_id: string
  title: string | null
  outline: string | null
  writing_content: string | null
  synthesis: string | null
  kernidee: string | null
  brain_dump: string | null
  // Book-level: who is this for? (one sentence)
  zielleser?: string | null
  // Book-level: recurring concepts/metaphors/arguments running through the book
  roter_faden?: string | null
  // Chapter-level: what role this chapter plays in the book (not its content)
  chapter_function?: string | null
  kind: ProjectKind
  // 'fiction' projects live in the Fiction workspace and reuse the
  // book/chapter machinery; 'nonfiction' is everything else.
  genre?: ProjectGenre
  parent_project_id: string | null
  chapter_order: number | null
  chat_role?: ChatRole
  source_idea_ids: string[]
  status: ProjectStatus
  created_at: string
  completed_at: string | null
}

// Shape returned from /api/ideas/[id] with inputs joined
export interface IdeaWithInputs extends Idea {
  inputs: Input[]
}

// Lernen — concept notes in your own words (Feynman) + connections
export interface Concept {
  id: string
  user_id: string
  title: string | null
  summary: string | null      // one sentence in own words
  own_example: string | null  // the concrete example that makes it stick
  body: string | null         // formal/scientific background
  source: string | null       // legacy free-text origin (superseded by source_id)
  source_id?: string | null   // structured link to a Source entity
  created_at: string
  updated_at: string
}

export type SourceType = 'book' | 'article' | 'podcast' | 'course' | 'conversation' | 'other'
export type SourceStatus = 'want' | 'reading' | 'done'

// A thing you learn from — book, article, podcast, …
export interface Source {
  id: string
  user_id: string
  type: SourceType
  title: string | null
  author: string | null
  status: SourceStatus
  created_at: string
  updated_at: string
}

// A raw reading note (literature note) bound to one source.
export interface SourceNote {
  id: string
  source_id: string
  user_id: string
  content: string
  location: string | null
  created_at: string
}

// Undirected (stored as a single directed row, queried both ways).
export interface ConceptLink {
  from_id: string
  to_id: string
  user_id: string
  // Short text on WHY the two concepts belong together.
  note: string | null
  created_at: string
}

// Standing personal questions ("Wie überwinde ich Overthinking?"). Long-lived.
export interface Goal {
  id: string
  user_id: string
  title: string | null
  description: string | null
  created_at: string
  updated_at: string
}

// Concept ↔ Goal pairing with a per-pair reflection.
export interface ConceptGoal {
  concept_id: string
  goal_id: string
  user_id: string
  reflection: string | null
  created_at: string
  updated_at: string
}

// Handwerk — a permanent snippet (no promote, no AI)
export interface CraftSnippet {
  id: string
  user_id: string
  content: string
  mood: string | null
  kniff: string | null
  created_at: string
}

export type FeedStatus = 'new' | 'read' | 'archived'

export interface FeedPost {
  id: string
  user_id: string
  platform: string
  external_id: string
  url: string | null
  author_username: string
  author_name: string | null
  post_type: 'reel' | 'carousel' | 'post'
  published_at: string | null
  caption: string | null
  transcript: string | null
  slide_text: string | null
  on_screen_text: string | null
  main_text: string
  main_source: 'transcript' | 'slides' | 'onscreen' | 'caption'
  truncated: boolean
  status: FeedStatus
  draft: string | null
  draft_platform: DraftPlatform
  draft_status: DraftStatus
  draft_updated_at: string | null
  eden_post_id: string | null
  created_at: string
}

export type DraftPlatform = 'threads' | 'substack' | 'both'
export type DraftStatus = 'none' | 'writing' | 'ready' | 'sent'

export interface Reel {
  id: string
  user_id: string
  number: number
  place: string
  date_label: string
  title: string
  content: string
  font: 'serif' | 'mono'
  camera: boolean
  mic: boolean
  key_sound: boolean
  speed: 'slow' | 'natural' | 'fast'
  text_size: 's' | 'm' | 'l'
  text_px: number
  type_ms: number
  pre_s: number
  post_s: number
  cam_height: 's' | 'm' | 'l'
  cam_zoom: number
  cam_x: number
  cam_y: number
  status: 'draft' | 'recorded'
  recorded_at: string | null
  created_at: string
  updated_at: string
}

// ---- Boards (moodboards) --------------------------------------------------

export interface Board {
  id: string
  user_id: string
  title: string
  view_x: number
  view_y: number
  view_zoom: number
  created_at: string
  updated_at: string
}

export type BoardItemKind = 'image' | 'heading' | 'note' | 'palette' | 'divider'

export interface BoardItemData {
  src?: string        // image: public URL
  path?: string       // image: storage path, for deleting
  text?: string       // heading / note
  size?: 's' | 'm' | 'l' // heading size
  colors?: string[]   // palette: hex colours
  vertical?: boolean  // divider orientation
}

export interface BoardItem {
  id: string
  board_id: string
  user_id: string
  kind: BoardItemKind
  x: number
  y: number
  w: number
  h: number
  z: number
  data: BoardItemData
  created_at: string
  updated_at: string
}
