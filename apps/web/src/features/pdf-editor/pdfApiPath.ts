/** `/api/pdf-documents/<id>` for members, `/api/pdf-documents/public/<id>` for guests of a public link. */
export function pdfApiPath(documentId: string, guest: boolean): string {
  return `/api/pdf-documents/${guest ? 'public/' : ''}${documentId}`;
}
