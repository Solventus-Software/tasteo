import QRCode from 'qrcode';

/**
 * QR Code size variants
 */
export const QR_SIZES = {
  xs: 128,
  sm: 200,
  md: 300,
  lg: 400,
  xl: 512,
} as const;

export type QRSize = keyof typeof QR_SIZES;

/**
 * Label format variants for downloadable QR codes
 */
export const LABEL_FORMATS = {
  compact: {
    name: 'Compact',
    description: 'QR code only',
    width: 500,
    height: 500,
    includeText: false,
  },
  standard: {
    name: 'Standard',
    description: 'QR code with table info',
    width: 600,
    height: 600,
    includeText: true,
  },
  detailed: {
    name: 'Detailed',
    description: 'QR code with full details',
    width: 650,
    height: 650,
    includeText: true,
  },
} as const;

export type LabelFormat = keyof typeof LABEL_FORMATS;

/**
 * Print layout options
 */
export const PRINT_LAYOUTS = {
  single: {
    name: 'Single (1 per page)',
    columns: 1,
    rows: 1,
    pageSize: 'A4',
  },
  grid_2x2: {
    name: 'Grid 2x2 (4 per page)',
    columns: 2,
    rows: 2,
    pageSize: 'A4',
  },
  grid_3x3: {
    name: 'Grid 3x3 (9 per page)',
    columns: 3,
    rows: 3,
    pageSize: 'A4',
  },
  grid_4x4: {
    name: 'Grid 4x4 (16 per page)',
    columns: 4,
    rows: 4,
    pageSize: 'A4',
  },
} as const;

export type PrintLayout = keyof typeof PRINT_LAYOUTS;

/**
 * Generate QR code URL for a table
 */
export function generateQRCodeURL(
  qrTokenUuid: string,
  baseUrl?: string
): string {
  const domain = baseUrl || process.env.NEXT_PUBLIC_APP_URL || window.location.origin;
  return `${domain}/qr/${qrTokenUuid}`;
}

/**
 * Generate QR code as canvas element
 */
async function generateQRCodeCanvas(
  data: string,
  size: QRSize = 'md',
  options?: {
    errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
    margin?: number;
    color?: {
      dark?: string;
      light?: string;
    };
  }
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  const qrSize = QR_SIZES[size];

  await QRCode.toCanvas(canvas, data, {
    errorCorrectionLevel: options?.errorCorrectionLevel || 'M',
    margin: options?.margin ?? 2,
    width: qrSize,
    color: {
      dark: options?.color?.dark || '#000000',
      light: options?.color?.light || '#FFFFFF',
    },
  });

  return canvas;
}

/**
 * Wait for Satoshi (loaded from Fontshare by the root layout) before drawing
 * on the canvas, which cannot fall back to it later.
 */
async function loadSatoshiFont(weight: 'regular' | 'medium' | 'bold'): Promise<void> {
  const fontWeights = { regular: '400', medium: '500', bold: '700' };
  try {
    await document.fonts.load(`${fontWeights[weight]} 24px Satoshi`);
  } catch {
    // Offline or blocked: the label falls back to the system font.
  }
}

/**
 * Load Nunito font for canvas rendering (for brand text)
 */
async function loadNunitoFont(weight: 'bold'): Promise<void> {
  const fontFiles = {
    bold: '/fonts/Nunito/TTF/Nunito-Bold.ttf',
  };

  const fontWeights = {
    bold: '700',
  };

  const fontFace = new FontFace('Nunito', `url(${fontFiles[weight]})`, {
    weight: fontWeights[weight],
  });

  await fontFace.load();
  document.fonts.add(fontFace);
}

/**
 * Load Tasteo logo as an image for canvas rendering
 * Using PNG for better canvas/PDF compatibility
 */
async function loadTasteoLogo(size: number): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load Tasteo logo'));
    // Use appropriate size based on requested size
    if (size <= 32) {
      img.src = '/logo/tasteo_black_32x32.png';
    } else if (size <= 64) {
      img.src = '/logo/tasteo_black_64x64.png';
    } else if (size <= 128) {
      img.src = '/logo/tasteo_black_128x128.png';
    } else {
      img.src = '/logo/tasteo_black_256x256.png';
    }
    // Don't set img.width/height - let canvas drawImage handle sizing
  });
}

/**
 * Generate QR code label with table information
 * Now with modern Tasteo brand styling
 */
async function generateQRCodeLabel(
  data: string,
  format: LabelFormat,
  options?: {
    tableNumber?: string;
    tableName?: string;
    restaurantName?: string;
    instructions?: string;
    qrSize?: QRSize;
  }
): Promise<HTMLCanvasElement> {
  // Load Satoshi and Nunito fonts for canvas rendering
  await Promise.all([
    loadSatoshiFont('regular'),
    loadSatoshiFont('medium'),
    loadSatoshiFont('bold'),
    loadNunitoFont('bold'),
  ]);

  const labelConfig = LABEL_FORMATS[format];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Failed to get canvas context');
  }

  // Set canvas size
  canvas.width = labelConfig.width;
  canvas.height = labelConfig.height;

  // Fill background with white
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Generate QR code
  const qrSize = options?.qrSize || 'md';
  const qrCanvas = await generateQRCodeCanvas(data, qrSize, {
    errorCorrectionLevel: 'H', // High error correction for labels
    margin: 2,
  });

  // Calculate layout positions with tight spacing
  const padding = 30;
  const qrDisplaySize = Math.min(QR_SIZES[qrSize], labelConfig.width - (padding * 4));
  const qrX = (canvas.width - qrDisplaySize) / 2;

  if (labelConfig.includeText) {
    let currentY = padding;

    // Restaurant name at top
    if (options?.restaurantName) {
      ctx.fillStyle = '#1F2937'; // Dark gray
      ctx.font = '500 24px Satoshi, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(options.restaurantName.toUpperCase(), canvas.width / 2, currentY);
      currentY += 40;
    }

    // Instructions below restaurant name, above QR code
    if (options?.instructions) {
      ctx.fillStyle = '#6B7280';
      ctx.font = '400 14px Satoshi, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      // Word wrap instructions
      const words = options.instructions.split(' ');
      let line = '';
      const maxWidth = canvas.width - (padding * 2);

      for (const word of words) {
        const testLine = line + word + ' ';
        const metrics = ctx.measureText(testLine);

        if (metrics.width > maxWidth && line !== '') {
          ctx.fillText(line.trim(), canvas.width / 2, currentY);
          line = word + ' ';
          currentY += 20;
        } else {
          line = testLine;
        }
      }

      if (line.trim() !== '') {
        ctx.fillText(line.trim(), canvas.width / 2, currentY);
        currentY += 25;
      }
    }

    // Draw QR code
    const qrY = currentY;

    // Draw QR code
    ctx.drawImage(qrCanvas, qrX, qrY, qrDisplaySize, qrDisplaySize);

    currentY += qrDisplaySize + 20;

    // Table info in black
    if (options?.tableNumber || options?.tableName) {
      const tableInfo = options.tableName || `MESA ${options.tableNumber}`;

      // Draw table label in black
      ctx.fillStyle = '#1F2937'; // Dark gray/black
      ctx.font = '700 32px Satoshi, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(tableInfo, canvas.width / 2, currentY);
      currentY += 45;
    }

    // Add separation before branding
    currentY += 15;

    // Tasteo branding close to content above
    const brandingY = currentY;
    const brandingTextLeft = 'Proporcionado por';
    const brandingTextRight = 'tasteo';

    // Measure left text with Satoshi regular
    ctx.fillStyle = '#000000';
    ctx.font = '400 12px Satoshi, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const textMetricsLeft = ctx.measureText(brandingTextLeft);
    const textWidthLeft = textMetricsLeft.width;

    // Measure right text with Nunito bold (bigger size)
    ctx.font = '700 16px Nunito, sans-serif';
    const textMetricsRight = ctx.measureText(brandingTextRight);
    const textWidthRight = textMetricsRight.width;

    const logoWidth = 14;
    const logoHeight = 20; // Tasteo logo aspect ratio is 32:45, so 14 * (45/32) ≈ 20
    const gapLeft = 10; // More separation between left text and logo
    const gapRight = 6; // Normal gap between logo and right text
    const totalWidth = textWidthLeft + gapLeft + logoWidth + gapRight + textWidthRight;
    const startX = (canvas.width - totalWidth) / 2;

    // Set reduced opacity for branding
    ctx.globalAlpha = 0.4;

    // Draw left text first (Satoshi regular)
    ctx.fillStyle = '#000000';
    ctx.font = '400 12px Satoshi, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(brandingTextLeft, startX, brandingY);

    // Load and draw Tasteo logo in the middle
    try {
      const logoImg = await loadTasteoLogo(logoWidth);
      // Center logo vertically with text: text is 12px tall, logo is 20px, offset to align baselines
      const logoOffsetY = -6; // Align logo better with text baseline (moved up more)
      ctx.drawImage(logoImg, startX + textWidthLeft + gapLeft, brandingY + logoOffsetY, logoWidth, logoHeight);
    } catch {
      // Fallback to black rectangle if logo fails to load
      ctx.fillStyle = '#000000';
      const logoOffsetY = -6;
      ctx.fillRect(startX + textWidthLeft + gapLeft, brandingY + logoOffsetY, logoWidth, logoHeight);
    }

    // Draw right text (tasteo) in Nunito bold (bigger size, moved up)
    ctx.fillStyle = '#000000';
    ctx.font = '700 16px Nunito, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(brandingTextRight, startX + textWidthLeft + gapLeft + logoWidth + gapRight, brandingY - 2);

    // Reset opacity for other elements
    ctx.globalAlpha = 1.0;

  } else {
    // Compact format - just center the QR code
    const qrY = (canvas.height - qrDisplaySize) / 2;

    // White background for QR
    const qrPadding = 20;
    const qrBoxSize = qrDisplaySize + (qrPadding * 2);
    const qrBoxX = (canvas.width - qrBoxSize) / 2;
    const qrBoxY = qrY - qrPadding;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);

    // Light border
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1;
    ctx.strokeRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);

    // Draw QR code
    ctx.drawImage(qrCanvas, qrX, qrY, qrDisplaySize, qrDisplaySize);
  }

  return canvas;
}

/**
 * Download QR code as PNG file
 */
export async function downloadQRCode(
  data: string,
  filename: string,
  format: LabelFormat = 'standard',
  options?: {
    tableNumber?: string;
    tableName?: string;
    restaurantName?: string;
    instructions?: string;
    qrSize?: QRSize;
  }
): Promise<void> {
  const canvas = await generateQRCodeLabel(data, format, options);

  // Convert canvas to blob
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Failed to generate QR code blob'));
      }
    }, 'image/png');
  });

  // Create download link
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Download multiple QR codes as a ZIP file
 */
export async function downloadQRCodesAsZip(
  tables: Array<{
    qrTokenUuid: string;
    tableNumber: string;
    tableName?: string | null;
  }>,
  restaurantName: string,
  format: LabelFormat = 'standard',
  options?: {
    instructions?: string;
    qrSize?: QRSize;
  }
): Promise<void> {
  // Dynamically import JSZip only when needed
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();

  // Generate QR codes for all tables
  for (const table of tables) {
    const qrUrl = generateQRCodeURL(table.qrTokenUuid);
    const canvas = await generateQRCodeLabel(qrUrl, format, {
      tableNumber: table.tableNumber,
      tableName: table.tableName || undefined,
      restaurantName,
      instructions: options?.instructions,
      qrSize: options?.qrSize,
    });

    // Convert canvas to blob
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to generate QR code blob'));
        }
      }, 'image/png');
    });

    // Add to zip
    const filename = table.tableName || `table-${table.tableNumber}`;
    zip.file(`${filename}.png`, blob);
  }

  // Generate and download ZIP
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(zipBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `qr-codes-${restaurantName.toLowerCase().replace(/\s+/g, '-')}.zip`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Print QR codes with specified layout
 */
export function printQRCodes(
  tables: Array<{
    qrTokenUuid: string;
    tableNumber: string;
    tableName?: string | null;
  }>,
  restaurantName: string,
  layout: PrintLayout = 'grid_2x2',
  format: LabelFormat = 'standard',
  options?: {
    instructions?: string;
    qrSize?: QRSize;
  }
): void {
  const layoutConfig = PRINT_LAYOUTS[layout];

  // Create a new window for printing
  const printWindow = window.open('', '_blank');

  if (!printWindow) {
    throw new Error('Failed to open print window');
  }

  // Generate HTML for print view
  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>QR Codes - ${restaurantName}</title>
        <style>
          @page {
            size: ${layoutConfig.pageSize};
            margin: 10mm;
          }

          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }

          body {
            font-family: system-ui, -apple-system, sans-serif;
            background: white;
          }

          .page {
            page-break-after: always;
            width: 100%;
            height: 100vh;
            display: grid;
            grid-template-columns: repeat(${layoutConfig.columns}, 1fr);
            grid-template-rows: repeat(${layoutConfig.rows}, 1fr);
            gap: 10mm;
            padding: 5mm;
          }

          .page:last-child {
            page-break-after: auto;
          }

          .qr-item {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            border: 1px solid #E5E7EB;
            border-radius: 8px;
            padding: 10px;
            background: white;
          }

          .qr-placeholder {
            width: 100%;
            max-width: 300px;
            aspect-ratio: 1;
            background: #F3F4F6;
            border-radius: 4px;
            display: flex;
            align-items: center;
            justify-content: center;
          }

          .qr-info {
            margin-top: 10px;
            text-align: center;
          }

          .restaurant-name {
            font-size: 14px;
            font-weight: 600;
            color: #1F2937;
            margin-bottom: 4px;
          }

          .table-number {
            font-size: 24px;
            font-weight: 700;
            color: #111827;
            margin-bottom: 4px;
          }

          .instructions {
            font-size: 12px;
            color: #6B7280;
            max-width: 300px;
            line-height: 1.4;
          }

          @media print {
            .page {
              page-break-after: always;
            }

            .page:last-child {
              page-break-after: auto;
            }
          }
        </style>
      </head>
      <body>
        <div id="content"></div>
        <script>
          // QR codes will be generated and injected here
          window.addEventListener('message', (event) => {
            if (event.data.type === 'QR_CODES_READY') {
              setTimeout(() => {
                window.print();
              }, 500);
            }
          });
        </script>
      </body>
    </html>
  `;

  printWindow.document.write(html);
  printWindow.document.close();

  // Generate QR codes and inject into print window
  const contentDiv = printWindow.document.getElementById('content');

  if (!contentDiv) {
    printWindow.close();
    throw new Error('Failed to find content div');
  }

  const itemsPerPage = layoutConfig.columns * layoutConfig.rows;
  const pages = Math.ceil(tables.length / itemsPerPage);

  (async () => {
    for (let pageIndex = 0; pageIndex < pages; pageIndex++) {
      const pageDiv = printWindow.document.createElement('div');
      pageDiv.className = 'page';

      const startIndex = pageIndex * itemsPerPage;
      const endIndex = Math.min(startIndex + itemsPerPage, tables.length);
      const pageTables = tables.slice(startIndex, endIndex);

      for (const table of pageTables) {
        const qrUrl = generateQRCodeURL(table.qrTokenUuid);
        const canvas = await generateQRCodeLabel(qrUrl, format, {
          tableNumber: table.tableNumber,
          tableName: table.tableName || undefined,
          restaurantName,
          instructions: options?.instructions,
          qrSize: options?.qrSize || 'sm',
        });

        const itemDiv = printWindow.document.createElement('div');
        itemDiv.className = 'qr-item';

        const img = printWindow.document.createElement('img');
        img.src = canvas.toDataURL('image/png');
        img.style.width = '100%';
        img.style.maxWidth = '300px';
        img.style.height = 'auto';

        itemDiv.appendChild(img);
        pageDiv.appendChild(itemDiv);
      }

      contentDiv.appendChild(pageDiv);
    }

    // Notify that QR codes are ready
    printWindow.postMessage({ type: 'QR_CODES_READY' }, '*');
  })();
}
