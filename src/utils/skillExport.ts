import JSZip from 'jszip';

export interface SkillExportInput {
  name: string;
  description?: string;
  content: string;
}

const UNSAFE_FILENAME_RE = /[\\/:*?"<>|\u0000-\u001f]/g;

export function sanitizeFileName(name: string): string {
  const cleaned = name.replace(UNSAFE_FILENAME_RE, '').trim().slice(0, 80);
  return cleaned || 'skill';
}

function yamlQuote(value: string): string {
  const flat = value.replace(/\s+/g, ' ').trim();
  return `"${flat.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function buildSkillMarkdown(name: string, description: string, content: string): string {
  return `---\nname: ${yamlQuote(name)}\ndescription: ${yamlQuote(description)}\n---\n\n${content.replace(/^\n+/, '')}\n`;
}

export function fallbackDescription(content: string): string {
  let inFence = false;
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (/^(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (!line) continue;
    if (/^(#{1,6}\s|---|-{3,}$)/.test(line)) continue;
    return line.slice(0, 500);
  }
  return '';
}

export async function buildSkillZip(input: SkillExportInput): Promise<Blob> {
  const name = input.name.trim() || '未命名提示词';
  const description = (input.description?.trim() || fallbackDescription(input.content)).slice(0, 500);
  const markdown = buildSkillMarkdown(name, description, input.content);
  const zip = new JSZip();
  zip.file('SKILL.md', markdown);
  return zip.generateAsync({ type: 'blob' });
}

export async function exportPromptAsSkill(input: SkillExportInput): Promise<string> {
  const blob = await buildSkillZip(input);
  const fileName = `${sanitizeFileName(input.name)}.zip`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return fileName;
}