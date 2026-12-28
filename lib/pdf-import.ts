import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  ImportParseError,
  parseInvoicePdfText,
  type ImportParseResult,
} from "./import-parse";

export type PdfImportErrorCode = "password_required" | "invalid_password" | "invalid_pdf";

export class PdfImportError extends Error {
  code: PdfImportErrorCode;

  constructor(code: PdfImportErrorCode, message: string) {
    super(message);
    this.name = "PdfImportError";
    this.code = code;
  }
}

function isPasswordError(error: unknown): error is { code?: number } {
  return (error as { name?: string })?.name === "PasswordException";
}

/** Extrai o texto do PDF (com suporte a senha) e interpreta a fatura. */
export async function extractPdfInvoice(
  buffer: ArrayBuffer,
  password?: string,
): Promise<ImportParseResult> {
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    password: password || undefined,
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
  });

  let pdf;
  try {
    pdf = await loadingTask.promise;
  } catch (error) {
    if (isPasswordError(error)) {
      if (error.code === 1) {
        throw new PdfImportError(
          "password_required",
          "Este PDF está protegido por senha. Informe a senha para continuar.",
        );
      }
      throw new PdfImportError("invalid_password", "Senha incorreta. Verifique e tente novamente.");
    }
    console.error("Falha ao abrir PDF:", error);
    throw new PdfImportError(
      "invalid_pdf",
      "Não foi possível abrir o PDF. Verifique se o arquivo é um PDF válido.",
    );
  }

  try {
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let current: string[] = [];
      for (const item of content.items) {
        if (!("str" in item)) continue;
        current.push(item.str);
        if (item.hasEOL) {
          lines.push(current.join(" "));
          current = [];
        }
      }
      if (current.length > 0) lines.push(current.join(" "));
      pages.push(lines.join("\n"));
    }
    const text = pages.map((page, index) => `=== PAGE ${index + 1} ===\n${page}`).join("\n");
    return parseInvoicePdfText(text);
  } catch (error) {
    if (error instanceof ImportParseError) throw error;
    console.error("Falha ao interpretar PDF:", error);
    throw new ImportParseError("Não foi possível extrair o texto da fatura em PDF.");
  } finally {
    await loadingTask.destroy();
  }
}
