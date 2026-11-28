'use client';

import { msg } from '@/lib/i18n/msg';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import {
  downloadQRCodesAsZip,
  LABEL_FORMATS,
  type LabelFormat,
  PRINT_LAYOUTS,
  printQRCodes,
  type PrintLayout,
  type QRSize,
} from '@/lib/utils/qr-code';
import { Download, Printer, QrCode } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, useEffect, useMemo } from 'react';

interface Table {
  id?: string;
  _id?: string;
  table_number: string;
  qr_token_uuid?: string | null;
  is_active?: boolean;
  section_id?: string | null;
}

// Helper to get table ID (supports both id and _id)
const getTableId = (table: Table): string => table._id || table.id || '';

interface BatchQRDownloadDialogProps {
  tables: Table[];
  restaurantName: string;
  sections?: Array<{ id: string; name: string }>;
  trigger?: React.ReactNode;
}

export function BatchQRDownloadDialog({
  tables,
  restaurantName,
  sections = [],
  trigger,
}: BatchQRDownloadDialogProps) {
  const t = useTranslations('tables');
  const [open, setOpen] = useState(false);
  const [selectedTableIds, setSelectedTableIds] = useState<Set<string>>(new Set());
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [labelFormat, setLabelFormat] = useState<LabelFormat>('standard');
  const [qrSize, setQrSize] = useState<QRSize>('md');
  const [printLayout, setPrintLayout] = useState<PrintLayout>('grid_2x2');
  const [includeInstructions, setIncludeInstructions] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [printing, setPrinting] = useState(false);

  const availableTables = useMemo(() => {
    let filtered = tables.filter((table) => table.is_active && table.qr_token_uuid);
    if (selectedSectionId) {
      filtered = filtered.filter((table) => table.section_id === selectedSectionId);
    }
    return filtered;
  }, [selectedSectionId, tables]);

  // Filter out selected tables that are no longer available when section filter changes
  useEffect(() => {
    const availableTableIds = new Set(availableTables.map((table) => getTableId(table)));
    setSelectedTableIds((prev) => {
      const filteredSelected = new Set(
        Array.from(prev).filter((id) => availableTableIds.has(id))
      );
      return filteredSelected.size !== prev.size ? filteredSelected : prev;
    });
  }, [availableTables]);

  const handleToggleTable = (tableId: string) => {
    const newSelected = new Set(selectedTableIds);
    if (newSelected.has(tableId)) {
      newSelected.delete(tableId);
    } else {
      newSelected.add(tableId);
    }
    setSelectedTableIds(newSelected);
  };

  const handleSelectAll = () => {
    if (selectedTableIds.size === availableTables.length) {
      setSelectedTableIds(new Set());
    } else {
      setSelectedTableIds(new Set(availableTables.map((table) => getTableId(table))));
    }
  };

  const handleDownloadZip = async () => {
    if (selectedTableIds.size === 0) {
      toast.error(msg("No hay mesas seleccionadas"), {
        description: t('dialogs.batchQR.selectAtLeastOne'),
      });
      return;
    }

    try {
      setDownloading(true);

      const selectedTables = availableTables
        .filter((table) => selectedTableIds.has(getTableId(table)) && table.qr_token_uuid)
        .map((table) => ({
          qrTokenUuid: table.qr_token_uuid as string, // Filtered above ensures this is defined
          tableNumber: table.table_number,
          tableName: null,
        }));

      await downloadQRCodesAsZip(selectedTables, restaurantName, labelFormat, {
        instructions: includeInstructions
          ? 'Scan to view menu and place order'
          : undefined,
        qrSize,
      });

      toast.success(msg("Códigos QR descargados"), {
        description: t('dialogs.batchQR.downloaded', { count: selectedTableIds.size }),
      });

      setOpen(false);
    } catch (error) {
      console.error('Failed to download QR codes:', error);
      toast.error(msg("Error en la descarga"), {
        description: t('dialogs.batchQR.downloadFailed'),
      });
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = () => {
    if (selectedTableIds.size === 0) {
      toast.error(msg("No hay mesas seleccionadas"), {
        description: t('dialogs.batchQR.selectAtLeastOne'),
      });
      return;
    }

    try {
      setPrinting(true);

      const selectedTables = availableTables
        .filter((table) => selectedTableIds.has(getTableId(table)) && table.qr_token_uuid)
        .map((table) => ({
          qrTokenUuid: table.qr_token_uuid as string, // Filtered above ensures this is defined
          tableNumber: table.table_number,
          tableName: null,
        }));

      printQRCodes(selectedTables, restaurantName, printLayout, labelFormat, {
        instructions: includeInstructions
          ? 'Scan to view menu and place order'
          : undefined,
        qrSize,
      });

      toast.success(msg("Vista de impresión abierta"), {
        description: t('dialogs.batchQR.preparingPrint', { count: selectedTableIds.size }),
      });

      // Don't close dialog so user can print again if needed
    } catch (error) {
      console.error('Failed to print QR codes:', error);
      toast.error(msg("Error de impresión"), {
        description: t('dialogs.batchQR.printFailed'),
      });
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline">
            <QrCode className="mr-2 size-4" />
            {msg("Códigos QR de las mesas")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{msg("Descargar códigos QR")}</DialogTitle>
          <DialogDescription>
            {msg("Elige las mesas y el formato de los códigos QR para descargar o imprimir")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Section Filter Buttons */}
          {sections.length > 0 && (
            <div className="space-y-3">
              <Label className="text-base font-semibold">{t('dialogs.batchQR.filterBySection')}</Label>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={selectedSectionId === null ? "default" : "outline"}
                  size="md"
                  onClick={() => setSelectedSectionId(null)}
                  className={selectedSectionId === null ? "bg-tasteo-gradient-primary text-white" : ""}
                >
                  {t('dialogs.batchQR.allTables')}
                </Button>
                {sections.map((section) => (
                  <Button
                    key={section.id}
                    variant={selectedSectionId === section.id ? "default" : "outline"}
                    size="md"
                    onClick={() => setSelectedSectionId(section.id)}
                    className={selectedSectionId === section.id ? "bg-tasteo-gradient-primary text-white" : ""}
                  >
                    {section.name}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <Separator />

          {/* Table Selection */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-base font-semibold">
                {t('dialogs.batchQR.selectTables', { selected: selectedTableIds.size, total: availableTables.length })}
              </Label>
              <Button variant="outline" size="md" onClick={handleSelectAll}>
                {selectedTableIds.size === availableTables.length
                  ? t('dialogs.batchQR.deselectAll')
                  : t('dialogs.batchQR.selectAll')}
              </Button>
            </div>

            <div className="max-h-60 overflow-y-auto rounded-lg border">
              {availableTables.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  {msg("No hay mesas disponibles. Deben estar activas y tener código QR.")}
                </div>
              ) : (
                <div className="divide-y">
                  {availableTables.map((table) => (
                    <div
                      key={getTableId(table)}
                      className="flex items-center gap-3 p-3 hover:bg-muted/50"
                    >
                      <Checkbox
                        id={`table-${getTableId(table)}`}
                        checked={selectedTableIds.has(getTableId(table))}
                        onCheckedChange={() => handleToggleTable(getTableId(table))}
                      />
                      <Label
                        htmlFor={`table-${getTableId(table)}`}
                        className="flex-1 cursor-pointer font-normal"
                      >
                        <div className="font-medium">
                          {t('dialogs.batchQR.table', { number: table.table_number })}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {t('dialogs.batchQR.tableNumber', { number: table.table_number })}
                        </div>
                      </Label>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <Separator />

          {/* Format Options */}
          <div className="space-y-4">
            <Label className="text-base font-semibold">{msg("Opciones del código QR")}</Label>

            {/* Label Format */}
            <div className="space-y-2">
              <Label htmlFor="label-format">{msg("Formato de la etiqueta")}</Label>
              <Select
                value={labelFormat}
                onValueChange={(value) => setLabelFormat(value as LabelFormat)}
              >
                <SelectTrigger id="label-format">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.keys(LABEL_FORMATS).map((key) => (
                    <SelectItem key={key} value={key}>
                      <div className="text-left">
                        <div className="font-medium">{t(`qr.formats.${key}.name`)}</div>
                        <div className="text-xs text-muted-foreground">
                          {t(`qr.formats.${key}.description`)}
                        </div>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* QR Size */}
            <div className="space-y-2">
              <Label htmlFor="qr-size">{msg("Tamaño del código QR")}</Label>
              <Select
                value={qrSize}
                onValueChange={(value) => setQrSize(value as QRSize)}
              >
                <SelectTrigger id="qr-size">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="xs">{t('qr.sizeXS')}</SelectItem>
                  <SelectItem value="sm">{t('qr.sizeSM')}</SelectItem>
                  <SelectItem value="md">{t('qr.sizeMD')}</SelectItem>
                  <SelectItem value="lg">{t('qr.sizeLG')}</SelectItem>
                  <SelectItem value="xl">{t('qr.sizeXL')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Print Layout */}
            <div className="space-y-2">
              <Label htmlFor="print-layout">{msg("Diseño de impresión")}</Label>
              <Select
                value={printLayout}
                onValueChange={(value) => setPrintLayout(value as PrintLayout)}
              >
                <SelectTrigger id="print-layout">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.keys(PRINT_LAYOUTS).map((key) => (
                    <SelectItem key={key} value={key}>
                      {t(`dialogs.batchQR.layouts.${key}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Include Instructions */}
            <div className="flex items-center gap-2">
              <Checkbox
                id="include-instructions"
                checked={includeInstructions}
                onCheckedChange={(checked) =>
                  setIncludeInstructions(checked === true)
                }
              />
              <Label htmlFor="include-instructions" className="cursor-pointer font-normal">
                {msg("Incluir instrucciones para escanear")}
              </Label>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            size="md"
            onClick={handlePrint}
            disabled={selectedTableIds.size === 0 || printing}
          >
            <Printer className="mr-2 size-4" />
            {printing ? t('dialogs.batchQR.printing') : t('dialogs.batchQR.print')}
          </Button>
          <Button
            size="md"
            onClick={handleDownloadZip}
            disabled={selectedTableIds.size === 0 || downloading}
          >
            <Download className="mr-2 size-4" />
            {downloading ? t('dialogs.batchQR.downloading') : t('dialogs.batchQR.downloadZip')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
