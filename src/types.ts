export type ActivityKind = 'standard' | 'compare' | 'assistant' | 'guide' | 'service' | 'settings' | 'account';

export interface RecentActivity {
  id: string;
  kind: ActivityKind;
  title: string;
  detail?: string;
  at: string;
}

export interface Preferences {
  /** Language code used for AI answers. */
  language: string;
}

export interface CitationPassage {
  heading: string;
  excerpt: string;
}

export interface Citation {
  /** Source number shown in the answer, for example [1]. */
  index?: number;
  /** Source title or record label. */
  label: string;
  /** Where the source can be checked, for example a URL. */
  reference: string;
  /** Optional caveat shown under the reference. */
  note?: string;
  /** Optional link to the cited document. Synthetic sources never have a link. */
  url?: string;
  /** True when the source is a synthetic test document, not BIS content. */
  synthetic?: boolean;
  /** True when the source is an original BIS SmartAssist guide with an official BIS reference page. */
  original?: boolean;
  /** Supporting passages from this source that back the answer. */
  passages?: CitationPassage[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'notice';
  content: string;
  createdAt: string;
  citations?: Citation[];
}

export interface Conversation {
  id: string;
  title: string;
  language: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}
