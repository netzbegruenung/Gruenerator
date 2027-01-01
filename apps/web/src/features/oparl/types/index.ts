export interface OparlPaper {
  id: string;
  title: string;
  city: string;
  date?: string;
  paperType?: string;
  reference?: string;
  fullText?: string;
  sourceUrl?: string;
  mainFileUrl?: string;
  matchedChunk?: string;
  score: number;
}
