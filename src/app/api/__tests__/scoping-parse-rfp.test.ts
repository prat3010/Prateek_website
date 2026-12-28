import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import pako from 'pako';
import { POST, extractTextFromPdfBuffer } from '../scoping/parse-rfp/route';
import { extractTextFromDocxBuffer } from '@/lib/scoping/extractDocx';

function buildMinimalZip(entries: Array<{ name: string; content: string; deflate?: boolean }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf-8');
    const rawBuf = Buffer.from(entry.content, 'utf-8');
    const method = entry.deflate ? 8 : 0;
    const dataBuf = entry.deflate ? Buffer.from(pako.deflateRaw(rawBuf)) : rawBuf;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt32LE(0, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt32LE(offset, 42);

    localParts.push(localHeader, nameBuf, dataBuf);
    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + dataBuf.length;
  }

  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

describe('POST /api/scoping/parse-rfp', () => {
  it('returns 400 when no document or filename is provided', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '10.0.1.1',
      },
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('No document file provided');
  });

  it('returns 415 for unsupported file extension', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '10.0.1.2',
      },
      body: JSON.stringify({ filename: 'design.png', content: 'binary' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(415);
    const data = await res.json();
    expect(data.error).toContain('Unsupported file format');
  });

  it('parses a text/markdown PRD file into structured blueprint', async () => {
    const prdContent = `
# Project RFP: Enterprise AI Knowledge Base & RAG Copilot
We need a SaaS platform where enterprise teams can upload PDFs, search semantically with pgvector, and ask questions with cited sources.
Requirements:
- User login with Google OAuth
- Admin center for managing users
- Citation downloads
- Billing subscriptions
    `;
    const req = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '10.0.1.3',
      },
      body: JSON.stringify({ filename: 'enterprise_rag_prd.md', content: prdContent }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.archetypeId).toBe('ai_rag_app');
    expect(data.baseEngineId).toBe('saas');
    expect(data.featureIds).toContain('ai_rag');
    expect(data.featureIds).toContain('auth');
    expect(data.featureIds).not.toContain('search');
    expect(data.telemetry).toBeDefined();
    expect(data.telemetry.modelUsed).toBe('catalog-heuristic-extractor');
  });

  it('correctly maps RFP with LMS to cms instead of phantom blog', async () => {
    const prdContent = `
# Project RFP: Course Learning Academy
Requirements:
- Student login
- Video courses and lessons
- Payment gateway for course enrollments
    `;
    const req = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '10.0.1.4',
      },
      body: JSON.stringify({ filename: 'lms_prd.md', content: prdContent }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.archetypeId).toBe('lms_portal');
    expect(data.featureIds).toContain('cms');
    expect(data.featureIds).not.toContain('blog');
  });

  it('correctly maps RFP with E-Commerce to integrations instead of phantom analytics', async () => {
    const prdContent = `
# Project RFP: Direct to Consumer E-Commerce Store
Requirements:
- Product catalog
- Shopping cart
- Checkout and payments
    `;
    const req = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '10.0.1.5',
      },
      body: JSON.stringify({ filename: 'store_rfp.md', content: prdContent }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.archetypeId).toBe('ecommerce');
    expect(data.featureIds).toContain('integrations');
    expect(data.featureIds).not.toContain('analytics');
  });

  it('handles multipart/form-data file upload with text sanitization', async () => {
    const mockFile = {
      name: 'healthcare_voice.txt',
      size: 120,
      text: async () => '# RFP: Healthcare AI\nNeed speech calling bot with appointment booking\x00\x08',
    };
    const mockFormData = {
      get: (key: string) => (key === 'file' ? mockFile : 'USD'),
    };

    const req = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
      method: 'POST',
      headers: {
        'x-forwarded-for': '10.0.1.6',
      },
    });
    vi.spyOn(req, 'formData').mockResolvedValue(mockFormData as unknown as FormData);

    const res = await POST(req);
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.archetypeId).toBe('voice_ai_agent_app');
    expect(data.featureIds).toContain('ai_voice_agent');
    expect(data.featureIds).toContain('ai_rag');
  });

  it('returns 413 when file exceeds maximum allowed size (25MB)', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '10.0.1.7',
      },
      body: JSON.stringify({
        filename: 'huge_document.pdf',
        content: 'content',
        size: 30 * 1024 * 1024, // 30MB
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(413);
    const data = await res.json();
    expect(data.error).toContain('File exceeds maximum allowed size');
  });

  it('wires to live cognitive RetrieverClient when API key and tenant are configured', async () => {
    const mockIntentResponse = {
      success: true,
      data: {
        archetype_id: 'vision_ocr_saas',
        base_engine_id: 'saas',
        feature_ids: ['ai_vision_ocr', 'auth', 'payments', 'admin', 'email'],
        brand_asset_id: 'comprehensive',
        maintenance_plan_id: 'standard',
        suggested_timeline: '3 to 4 Weeks',
        confidence_score: 0.98,
        summary_rationale: 'Extracted by live Retriever LLM cognitive analysis.',
        retriever_engine_recommended: true,
        unrecognized_requirements: [],
      },
      model: 'meta-llama/llama-3.3-70b-instruct',
      provider: 'groq',
      inputTokens: 320,
      outputTokens: 95,
      latencyMs: 142,
    };

    const originalFetch = global.fetch;
    const prevTenant = process.env.RETRIEVER_SCOPING_TENANT_ID;
    const prevKey = process.env.RETRIEVER_SCOPING_API_KEY;

    process.env.RETRIEVER_SCOPING_TENANT_ID = 'test_scoping';
    process.env.RETRIEVER_SCOPING_API_KEY = 'test_key';

    global.fetch = async () =>
      new Response(JSON.stringify(mockIntentResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    try {
      const prdContent = `
# Project RFP: Multi-page Invoice Extraction and Vision OCR Platform
We need automated extraction of invoices with PDF document layout recognition.
Users need to log in and pay with Razorpay.
      `;
      const req = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.0.1.8',
        },
        body: JSON.stringify({
          filename: 'invoice_spec.md',
          content: prdContent,
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.telemetry.fallbackMode).toBe(false);
      expect(data.telemetry.modelUsed).toBe('meta-llama/llama-3.3-70b-instruct');
      expect(data.archetypeId).toBe('vision_ocr_saas');
      expect(data.featureIds).toContain('ai_vision_ocr');
    } finally {
      global.fetch = originalFetch;
      if (prevTenant === undefined) delete process.env.RETRIEVER_SCOPING_TENANT_ID; else process.env.RETRIEVER_SCOPING_TENANT_ID = prevTenant;
      if (prevKey === undefined) delete process.env.RETRIEVER_SCOPING_API_KEY; else process.env.RETRIEVER_SCOPING_API_KEY = prevKey;
    }
  });

  it('falls back to catalog heuristic when Retriever LLM throws network error', async () => {
    const originalFetch = global.fetch;
    const prevTenant = process.env.RETRIEVER_SCOPING_TENANT_ID;
    const prevKey = process.env.RETRIEVER_SCOPING_API_KEY;

    process.env.RETRIEVER_SCOPING_TENANT_ID = 'test_scoping';
    process.env.RETRIEVER_SCOPING_API_KEY = 'test_key';

    global.fetch = async () => {
      throw new Error('Connection refused to rag.prateeq.in');
    };

    try {
      const req = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.0.1.9',
        },
        body: JSON.stringify({
          filename: 'voice_ai_agent.md',
          content: 'Need conversational Voice AI calling bot with speech synthesis and knowledge base',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.telemetry.fallbackMode).toBe(true);
      expect(data.telemetry.modelUsed).toBe('catalog-heuristic-extractor');
      expect(data.archetypeId).toBe('voice_ai_agent_app');
      expect(data.featureIds).toContain('ai_voice_agent');
    } finally {
      global.fetch = originalFetch;
      if (prevTenant === undefined) delete process.env.RETRIEVER_SCOPING_TENANT_ID; else process.env.RETRIEVER_SCOPING_TENANT_ID = prevTenant;
      if (prevKey === undefined) delete process.env.RETRIEVER_SCOPING_API_KEY; else process.env.RETRIEVER_SCOPING_API_KEY = prevKey;
    }
  });

  it('stays in fallback mode when RETRIEVER_SCOPING_TENANT_ID is unconfigured even if API key exists', async () => {
    const prevTenant = process.env.RETRIEVER_SCOPING_TENANT_ID;
    const prevKey = process.env.RETRIEVER_SCOPING_API_KEY;

    delete process.env.RETRIEVER_SCOPING_TENANT_ID;
    process.env.RETRIEVER_SCOPING_API_KEY = 'test_key_without_tenant';

    try {
      const req = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.0.1.10',
        },
        body: JSON.stringify({
          filename: 'autonomous_agents.md',
          content: 'Need autonomous AI agent with tool calling and vector memory',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.telemetry.fallbackMode).toBe(true);
      expect(data.telemetry.modelUsed).toBe('catalog-heuristic-extractor');
      expect(data.archetypeId).toBe('autonomous_agents');
      expect(data.featureIds).toContain('ai_agents');
    } finally {
      if (prevTenant === undefined) delete process.env.RETRIEVER_SCOPING_TENANT_ID; else process.env.RETRIEVER_SCOPING_TENANT_ID = prevTenant;
      if (prevKey === undefined) delete process.env.RETRIEVER_SCOPING_API_KEY; else process.env.RETRIEVER_SCOPING_API_KEY = prevKey;
    }
  });

  it('extracts text streams directly from binary PDF files via extractTextFromPdfBuffer', async () => {
    const streamContent = 'BT /F1 12 Tf (Enterprise AI Knowledge Base and RAG specifications) Tj ET';
    const compressed = pako.deflate(Buffer.from(streamContent, 'latin1'));
    const pdfBuffer = Buffer.concat([
      Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length ' + compressed.length + ' /Filter /FlateDecode >>\nstream\n', 'latin1'),
      compressed,
      Buffer.from('\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF', 'latin1'),
    ]);

    const extracted = extractTextFromPdfBuffer(pdfBuffer);
    expect(extracted).toContain('Enterprise AI Knowledge Base and RAG specifications');

    // Test uploading this PDF via multipart/form-data with local heuristic isolation
    const prevTenant = process.env.RETRIEVER_SCOPING_TENANT_ID;
    const prevKey = process.env.RETRIEVER_SCOPING_API_KEY;
    delete process.env.RETRIEVER_SCOPING_TENANT_ID;
    delete process.env.RETRIEVER_SCOPING_API_KEY;

    try {
      const mockFile = {
        name: 'enterprise_spec.pdf',
        size: pdfBuffer.length,
        arrayBuffer: async () => pdfBuffer.buffer.slice(pdfBuffer.byteOffset, pdfBuffer.byteOffset + pdfBuffer.byteLength),
      };
      const mockFormData = {
        get: (key: string) => (key === 'file' ? mockFile : 'USD'),
      };

      const req = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
        method: 'POST',
        headers: {
          'x-forwarded-for': '10.0.1.11',
        },
      });
      vi.spyOn(req, 'formData').mockResolvedValue(mockFormData as unknown as FormData);

      const res = await POST(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.archetypeId).toBe('ai_rag_app');
      expect(data.featureIds).toContain('ai_rag');
      expect(data.telemetry.fallbackMode).toBe(true);
    } finally {
      if (prevTenant === undefined) delete process.env.RETRIEVER_SCOPING_TENANT_ID; else process.env.RETRIEVER_SCOPING_TENANT_ID = prevTenant;
      if (prevKey === undefined) delete process.env.RETRIEVER_SCOPING_API_KEY; else process.env.RETRIEVER_SCOPING_API_KEY = prevKey;
    }
  });

  it('extracts word/document.xml text from valid .docx ZIP uploads and rejects corrupt .docx with 400', async () => {
    const docxBuffer = buildMinimalZip([
      {
        name: 'word/document.xml',
        content:
          '<w:document><w:body><w:p><w:r><w:t>Internal CRM &amp; lead management dashboard</w:t></w:r></w:p></w:body></w:document>',
        deflate: true,
      },
    ]);

    expect(extractTextFromDocxBuffer(docxBuffer)).toContain('Internal CRM & lead management dashboard');

    const prevTenant = process.env.RETRIEVER_SCOPING_TENANT_ID;
    const prevKey = process.env.RETRIEVER_SCOPING_API_KEY;
    delete process.env.RETRIEVER_SCOPING_TENANT_ID;
    delete process.env.RETRIEVER_SCOPING_API_KEY;

    try {
      const mockFile = {
        name: 'requirements.docx',
        size: docxBuffer.length,
        arrayBuffer: async () =>
          docxBuffer.buffer.slice(docxBuffer.byteOffset, docxBuffer.byteOffset + docxBuffer.byteLength),
      };
      const req = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.1.12' },
      });
      vi.spyOn(req, 'formData').mockResolvedValue({ get: (k: string) => (k === 'file' ? mockFile : 'USD') } as unknown as FormData);

      const res = await POST(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.archetypeId).toBe('crm_admin');
      expect(data.featureIds).toContain('crm');

      // Corrupt .docx returns honest 400 instead of feeding binary bytes
      const badReq = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.1.13' },
        body: JSON.stringify({ filename: 'broken.docx', content: 'not-a-zip-archive' }),
      });
      const badRes = await POST(badReq);
      expect(badRes.status).toBe(400);
    } finally {
      if (prevTenant === undefined) delete process.env.RETRIEVER_SCOPING_TENANT_ID; else process.env.RETRIEVER_SCOPING_TENANT_ID = prevTenant;
      if (prevKey === undefined) delete process.env.RETRIEVER_SCOPING_API_KEY; else process.env.RETRIEVER_SCOPING_API_KEY = prevKey;
    }
  });

  it('defaults unrecognized RFP documents conservatively to business_multipage instead of saas_app', async () => {
    const prevTenant = process.env.RETRIEVER_SCOPING_TENANT_ID;
    const prevKey = process.env.RETRIEVER_SCOPING_API_KEY;
    delete process.env.RETRIEVER_SCOPING_TENANT_ID;
    delete process.env.RETRIEVER_SCOPING_API_KEY;
    try {
      const req = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.1.14' },
        body: JSON.stringify({
          filename: 'overview.md',
          content: 'We want a clean online presence to showcase our architecture studio and photo storage app.',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.archetypeId).toBe('business_multipage');
      expect(data.baseEngineId).toBe('multipage');
      expect(data.brandAssetId).not.toBe('scratch');
      expect(data.featureIds).not.toContain('ai_rag');
    } finally {
      if (prevTenant === undefined) delete process.env.RETRIEVER_SCOPING_TENANT_ID; else process.env.RETRIEVER_SCOPING_TENANT_ID = prevTenant;
      if (prevKey === undefined) delete process.env.RETRIEVER_SCOPING_API_KEY; else process.env.RETRIEVER_SCOPING_API_KEY = prevKey;
    }
  });

  it('ignores Word tracked deletions, handles PK\\x05\\x06 in ZIP comment, rejects spoofed deflate bombs, and rejects invalid extensions early', async () => {
    const docxWithDel = buildMinimalZip([
      {
        name: 'word/document.xml',
        content:
          '<w:document><w:body><w:p><w:del><w:r><w:delText>voice AI agent</w:delText></w:r></w:del><w:r><w:t>Simple company brochure site</w:t></w:r></w:p></w:body></w:document>',
        deflate: true,
      },
    ]);
    const fakeComment = Buffer.from([0x50, 0x4b, 0x05, 0x06, 0x00, 0x00, 0x00, 0x00]);
    const patched = Buffer.concat([docxWithDel, fakeComment]);
    const realEocdOffset = docxWithDel.length - 22;
    patched.writeUInt16LE(fakeComment.length, realEocdOffset + 20);
    const text = extractTextFromDocxBuffer(patched);
    expect(text).toContain('Simple company brochure site');
    expect(text).not.toContain('voice AI agent');

    const bigXml = '<w:document>' + 'A'.repeat(6 * 1024 * 1024) + '</w:document>';
    const bombBuf = buildMinimalZip([{ name: 'word/document.xml', content: bigXml, deflate: true }]);
    for (let i = 0; i < bombBuf.length - 28; i++) {
      if (bombBuf.readUInt32LE(i) === 0x02014b50) {
        bombBuf.writeUInt32LE(100, i + 24);
        break;
      }
    }
    expect(extractTextFromDocxBuffer(bombBuf)).toBeNull();

    const badExtReq = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.1.15' },
      body: JSON.stringify({ filename: 'malware.exe', content: 'binary' }),
    });
    expect((await POST(badExtReq)).status).toBe(415);
  });

  it('extracts uncompressed PDF streams, skips PDF FlateDecode bombs, handles self-closing <w:del/> and single-pass entities', () => {
    const uncompressedPdf = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Length 42 >>\nstream\nBT (Uncompressed Booking Spec) Tj ET\nendstream\nendobj\n%%EOF',
      'latin1'
    );
    expect(extractTextFromPdfBuffer(uncompressedPdf)).toContain('Uncompressed Booking Spec');

    const bombCompressed = pako.deflate(Buffer.from('(' + 'B'.repeat(3 * 1024 * 1024) + ')', 'latin1'));
    const bombPdf = Buffer.concat([
      Buffer.from('%PDF-1.4\n1 0 obj\nstream\n', 'latin1'),
      Buffer.from(bombCompressed),
      Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
    ]);
    expect(extractTextFromPdfBuffer(bombPdf)).not.toContain('BBBBBBBBBB');

    const docxSelfClosing = buildMinimalZip([
      {
        name: 'word/document.xml',
        content:
          '<w:document><w:body><w:p><w:del id="1"/><w:r><w:t>Keep &amp;lt;tag&amp;gt; text</w:t></w:r></w:p></w:body></w:document>',
        deflate: true,
      },
    ]);
    const extracted = extractTextFromDocxBuffer(docxSelfClosing);
    expect(extracted).toContain('Keep &lt;tag&gt; text');
  });

  it('decodes ToUnicode CMaps, UTF-16BE hex strings, nested parens, and octal escapes', () => {
    const cmapStream = `
begincmap
2 beginbfchar
<0001> <0052>
<0002> <0041>
endbfchar
1 beginbfrange
<0003> <0004> <0047>
endbfrange
endcmap`;
    const pdfWithCmap = Buffer.from(
      `%PDF-1.5
1 0 obj
<< /Length ${cmapStream.length} >>
stream
${cmapStream}
endstream
endobj
2 0 obj
stream
BT <0001000200030004> Tj <FEFF004F00430052> Tj (Portal \\050v2\\051 (Enterprise)) Tj ET
endstream
endobj
%%EOF`,
      'latin1'
    );

    const extracted = extractTextFromPdfBuffer(pdfWithCmap);
    expect(extracted).toContain('RAGH');
    expect(extracted).toContain('OCR');
    expect(extracted).toContain('Portal (v2) (Enterprise)');
  });

  it('returns honest 422 for scanned/image-only and encrypted PDFs instead of dumping raw binary syntax', async () => {
    const scannedPdf = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Type /XObject /Subtype /Image /Width 100 /Height 100 >>\nstream\n\xFF\xD8\xFF\xE0binaryimagedata\nendstream\nendobj\n%%EOF',
      'latin1'
    );
    const scannedReq = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.1.88' },
      body: JSON.stringify({ filename: 'scanned.pdf', content: scannedPdf.toString('base64') }),
    });
    const scannedRes = await POST(scannedReq);
    expect(scannedRes.status).toBe(422);
    const scannedData = await scannedRes.json();
    expect(scannedData.error).toMatch(/scanned or image-only/i);

    const encryptedPdf = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Encrypt 2 0 R >>\nendobj\n%%EOF',
      'latin1'
    );
    const encryptedReq = new NextRequest('http://localhost:3000/api/scoping/parse-rfp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.1.89' },
      body: JSON.stringify({ filename: 'locked.pdf', content: encryptedPdf.toString('base64') }),
    });
    const encryptedRes = await POST(encryptedReq);
    expect(encryptedRes.status).toBe(422);
    const encryptedData = await encryptedRes.json();
    expect(encryptedData.error).toMatch(/password-protected or encrypted/i);
  });
});
