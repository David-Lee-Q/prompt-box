import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import {
  sanitizeFileName,
  buildSkillMarkdown,
  fallbackDescription,
  buildSkillZip,
} from './skillExport';
import { parseSkillMarkdown } from './skillFileParser';

describe('sanitizeFileName', () => {
  it('移除文件系统非法字符', () => {
    expect(sanitizeFileName('a/b:c*d?e"f<g>h|i')).toBe('abcdefghi');
  });
  it('空结果回退为 skill', () => {
    expect(sanitizeFileName('***')).toBe('skill');
    expect(sanitizeFileName('   ')).toBe('skill');
  });
  it('保留中文与常用符号，截断超长名', () => {
    expect(sanitizeFileName('我的-技能_v1.0')).toBe('我的-技能_v1.0');
    expect(sanitizeFileName('x'.repeat(200))).toHaveLength(80);
  });
});

describe('buildSkillMarkdown', () => {
  it('生成 YAML frontmatter + 正文', () => {
    const md = buildSkillMarkdown('测试技能', '这是描述', '# 正文\n内容行');
    expect(md.startsWith('---\n')).toBe(true);
    expect(md).toContain('name: "测试技能"');
    expect(md).toContain('description: "这是描述"');
    expect(md).toContain('# 正文\n内容行');
  });

  it('特殊字符按 YAML 双引号规则转义并压平为单行', () => {
    const md = buildSkillMarkdown('a"b\\c', '第一行\n第二行: 值', 'body');
    expect(md).toContain('name: "a\\"b\\\\c"');
    expect(md).toContain('description: "第一行 第二行: 值"');
    // frontmatter 必须恰好两行键值，不被内容里的换行破坏
    const fm = md.match(/^---\n([\s\S]*?)\n---/);
    expect(fm?.[1].split('\n')).toHaveLength(2);
  });

  it('frontmatter 可被既有解析器（skillFileParser）读回', () => {
    const md = buildSkillMarkdown('部署技能', '部署并本地预览 Web 项目', '正文内容');
    const parsed = parseSkillMarkdown(md);
    expect(parsed.fmName).toBe('部署技能');
    expect(parsed.fmDescription).toBe('部署并本地预览 Web 项目');
  });

  it('剥离正文开头的多余空行', () => {
    const md = buildSkillMarkdown('名', '述', '\n\n\n正文');
    expect(md).toContain('---\n\n正文\n');
  });
});

describe('fallbackDescription', () => {
  it('跳过标题/分隔线/围栏，取首个实质段落行', () => {
    expect(fallbackDescription('# 标题\n\n---\n\n第一段内容\n第二段')).toBe('第一段内容');
    expect(fallbackDescription('```\ncode\n```\n真实首行')).toBe('真实首行');
  });
  it('无实质行时返回空串', () => {
    expect(fallbackDescription('# 只有标题')).toBe('');
  });
  it('超长描述截断到 500 字符', () => {
    expect(fallbackDescription('x'.repeat(900))).toHaveLength(500);
  });
});

describe('buildSkillZip', () => {
  it('zip 内仅含根级 SKILL.md，内容与构建一致', async () => {
    const blob = await buildSkillZip({ name: '技能X', description: '描述Y', content: '内容Z' });
    const zip = await JSZip.loadAsync(blob);
    expect(Object.keys(zip.files)).toEqual(['SKILL.md']);
    const text = await zip.file('SKILL.md')!.async('text');
    expect(text).toContain('name: "技能X"');
    expect(text).toContain('description: "描述Y"');
    expect(text).toContain('内容Z');
  });

  it('描述缺省时回退到正文首个实质段落', async () => {
    const blob = await buildSkillZip({ name: 'N', content: '# 标题\n\n自动描述内容' });
    const zip = await JSZip.loadAsync(blob);
    const text = await zip.file('SKILL.md')!.async('text');
    expect(text).toContain('description: "自动描述内容"');
  });

  it('名称为空时回退为「未命名提示词」', async () => {
    const blob = await buildSkillZip({ name: '  ', content: 'x' });
    const zip = await JSZip.loadAsync(blob);
    const text = await zip.file('SKILL.md')!.async('text');
    expect(text).toContain('name: "未命名提示词"');
  });

  it('加密内容原样打包（不做二次处理）', async () => {
    const cipher = 'D2aikucS+xYZ/base64+chars==';
    const blob = await buildSkillZip({ name: 'E', description: 'D', content: cipher });
    const zip = await JSZip.loadAsync(blob);
    const text = await zip.file('SKILL.md')!.async('text');
    expect(text).toContain(cipher);
  });
});