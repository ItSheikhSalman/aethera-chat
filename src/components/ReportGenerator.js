'use client';

import { useState } from 'react';
import { formatTime, formatDate } from '@/lib/utils';

export default function ReportGenerator({ messages, roomId, username, onClose }) {
  const [includeTimestamps, setIncludeTimestamps] = useState(true);
  const [includeMedia, setIncludeMedia] = useState(true);
  const [reportTitle, setReportTitle] = useState(`Chat Report — Room ${roomId}`);

  const generateHTML = () => {
    const now = new Date().toLocaleString();

    let html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${reportTitle}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      background: #f8f9fa;
      color: #1a1a2e;
      padding: 40px;
      line-height: 1.6;
    }
    .report-header {
      text-align: center;
      padding: 40px 20px;
      background: linear-gradient(135deg, #1e1e38, #14142d);
      color: white;
      border-radius: 16px;
      margin-bottom: 30px;
      border: 1px solid rgba(255,255,255,0.05);
    }
    .report-header h1 { font-size: 28px; margin-bottom: 8px; font-weight: 700; letter-spacing: -0.5px; }
    .report-header p { opacity: 0.7; font-size: 13px; text-transform: uppercase; letter-spacing: 2px; }
    .report-meta {
      display: flex;
      justify-content: space-between;
      padding: 16px 20px;
      background: white;
      border-radius: 12px;
      margin-bottom: 20px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.06);
      font-size: 14px;
      color: #666;
    }
    .messages-container {
      background: white;
      border-radius: 12px;
      padding: 24px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.06);
    }
    .date-sep {
      text-align: center;
      padding: 16px 0;
      color: #888;
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 1px;
    }
    .message {
      display: flex;
      margin-bottom: 16px;
      gap: 12px;
    }
    .message.sent { flex-direction: row-reverse; }
    .avatar {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      font-weight: 700;
      color: white;
      flex-shrink: 0;
    }
    .bubble {
      max-width: 70%;
      padding: 12px 18px;
      border-radius: 14px;
      font-size: 14px;
      line-height: 1.5;
    }
    .message.sent .bubble {
      background: #4834d4;
      color: white;
      border-bottom-right-radius: 4px;
    }
    .message.received .bubble {
      background: #f1f2f6;
      border-bottom-left-radius: 4px;
      border: 1px solid #e4e7eb;
    }
    .sender-name {
      font-size: 12px;
      font-weight: 700;
      color: #4834d4;
      margin-bottom: 4px;
    }
    .msg-time {
      font-size: 11px;
      opacity: 0.5;
      margin-top: 6px;
      text-align: right;
    }
    .msg-image { max-width: 320px; border-radius: 8px; margin: 8px 0; }
    .msg-file {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      background: rgba(0,0,0,0.04);
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      margin: 6px 0;
      border: 1px solid rgba(0,0,0,0.05);
    }
    .report-footer {
      text-align: center;
      padding: 30px;
      margin-top: 30px;
      color: #999;
      font-size: 12px;
      border-top: 1px solid #e4e7eb;
    }
    .encryption-notice {
      text-align: center;
      padding: 12px;
      background: #eef9f0;
      border: 1px solid #d4edda;
      border-radius: 8px;
      margin-bottom: 24px;
      font-size: 13px;
      color: #155724;
      font-weight: 600;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
    }
  </style>
</head>
<body>
  <div class="report-header">
    <h1>${reportTitle}</h1>
    <p>Aethera Chat Transcript</p>
  </div>

  <div class="report-meta">
    <span>Date Generated: ${now}</span>
    <span>Total Messages: ${messages.length}</span>
    <span>Exported By: ${username}</span>
  </div>

  <div class="messages-container">
    <div class="encryption-notice">
      Secure Transfer: This conversation was end-to-end encrypted locally using AES-256-GCM.
    </div>`;

    let lastDate = null;

    messages.forEach((msg) => {
      const msgDate = formatDate(msg.timestamp);
      if (msgDate !== lastDate) {
        html += `\n    <div class="date-sep">${msgDate}</div>`;
        lastDate = msgDate;
      }

      if (msg.type === 'system') {
        html += `\n    <div class="date-sep" style="font-style:italic; font-weight:normal; text-transform:none; letter-spacing:0">${msg.text}</div>`;
        return;
      }

      const isSent = msg.sender === username;
      const initials = msg.sender.slice(0, 2).toUpperCase();

      html += `
    <div class="message ${isSent ? 'sent' : 'received'}">
      <div class="avatar" style="background:${msg.color || '#6c5ce7'}">${initials}</div>
      <div class="bubble">
        ${!isSent ? `<div class="sender-name">${msg.sender}</div>` : ''}`;

      if (msg.fileUrl && includeMedia) {
        if (msg.fileType?.startsWith('image/')) {
          html += `\n        <img class="msg-image" src="${msg.fileUrl}" alt="${msg.fileName}" />`;
        } else {
          html += `\n        <div class="msg-file">[File] ${msg.fileName}</div>`;
        }
      }

      if (msg.text) {
        html += `\n        <div>${msg.text}</div>`;
      }

      if (includeTimestamps) {
        html += `\n        <div class="msg-time">${formatTime(msg.timestamp)}</div>`;
      }

      html += `
      </div>
    </div>`;
    });

    html += `
  </div>

  <div class="report-footer">
    <p>Aethera Chat — End-to-End Private P2P Communication</p>
    <p>This transcript was generated locally by the user. No data has been recorded on any server.</p>
  </div>
</body>
</html>`;

    return html;
  };

  const handleDownloadHTML = () => {
    const html = generateHTML();
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aethera-report-${roomId}-${Date.now()}.html`;
    a.click();
    URL.revokeObjectURL(url);
    onClose();
  };

  const handlePrintPDF = () => {
    const html = generateHTML();
    const printWindow = window.open('', '_blank');
    printWindow.document.write(html);
    printWindow.document.close();
    setTimeout(() => {
      printWindow.print();
    }, 500);
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Generate Report</h2>

        <div className="modal-body">
          <div className="input-group" style={{ marginBottom: '16px' }}>
            <label>Report Title</label>
            <input
              type="text"
              className="input-field"
              value={reportTitle}
              onChange={(e) => setReportTitle(e.target.value)}
            />
          </div>

          <div className="checkbox-group">
            <label className="checkbox-item">
              <input
                type="checkbox"
                checked={includeTimestamps}
                onChange={(e) => setIncludeTimestamps(e.target.checked)}
              />
              Include timestamps
            </label>

            <label className="checkbox-item">
              <input
                type="checkbox"
                checked={includeMedia}
                onChange={(e) => setIncludeMedia(e.target.checked)}
              />
              Include media (images/files)
            </label>
          </div>

          <p style={{ fontSize: '13px', color: 'var(--text-tertiary)', marginTop: '16px' }}>
            {messages.filter(m => m.type !== 'system').length} messages will be exported
          </p>
        </div>

        <div className="modal-actions">
          <button className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={handleDownloadHTML}>
            Download HTML
          </button>
          <button className="btn btn-accent" onClick={handlePrintPDF}>
            Print / PDF
          </button>
        </div>
      </div>
    </div>
  );
}
