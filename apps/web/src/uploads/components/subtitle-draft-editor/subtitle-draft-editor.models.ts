export interface SubtitleDraftEditorProps {
  uploadId: string;
  busy: boolean;
}

export interface SubtitleDraftEditorEmits {
  submit: [data: FormData];
}
