<?php

namespace App\Support;

/**
 * Lightweight, zero-dependency pure-PHP A4 PDF invoice generator (< 10 KB, < 5ms).
 * Uses standard built-in Helvetica font with zero remote URLs or external assets.
 */
class SimpleInvoicePdf
{
    public static function render(array $data): string
    {
        $ops = [];

        $text = function (float $x, float $y, string $str, int $size = 10, bool $bold = false, string $rgb = '0.12 0.16 0.23') use (&$ops) {
            $font = $bold ? 'F2' : 'F1';
            $clean = self::pdfEscape(self::toAscii($str));
            $ops[] = "BT /{$font} {$size} Tf {$rgb} rg 1 0 0 1 {$x} {$y} Tm ({$clean}) Tj ET";
        };

        $rect = function (float $x, float $y, float $w, float $h, string $fillRgb, ?string $strokeRgb = null) use (&$ops) {
            if ($strokeRgb) {
                $ops[] = "{$fillRgb} rg {$strokeRgb} RG 0.8 w {$x} {$y} {$w} {$h} re B";
            } else {
                $ops[] = "{$fillRgb} rg {$x} {$y} {$w} {$h} re f";
            }
        };

        $line = function (float $x1, float $y1, float $x2, float $y2, string $rgb = '0.80 0.84 0.88', float $w = 0.7) use (&$ops) {
            $ops[] = "{$rgb} RG {$w} w {$x1} {$y1} m {$x2} {$y2} l S";
        };

        // Page size A4: 595 x 842 pt
        $left = 36;
        $right = 559;
        $width = $right - $left;

        // Outer border
        $rect($left, 46, $width, 760, '1 1 1', '0.80 0.84 0.88');

        // Header bar (#0F766E) + teal accent stripe (#14B8A6)
        $rect($left, 726, $width, 80, '0.06 0.46 0.43');
        $rect($left, 721, $width, 5, '0.08 0.72 0.65');

        $status = strtoupper((string) ($data['invoice_status'] ?? 'UNPAID'));
        $isPaid = !empty($data['is_paid_invoice']) || $status === 'FULL PAID';
        $isDue = !empty($data['is_due_invoice']) || $status === 'DUE';
        $heading = $isPaid ? 'PAID INVOICE' : ($isDue ? 'DUE INVOICE' : 'INVOICE');

        $text(56, 782, 'TANTRATA SOLUTION PVT. LTD.', 9, true, '0.80 0.98 0.95');
        $text(56, 758, $heading, 20, true, '1 1 1');
        $ref = (string) ($data['invoice_ref'] ?? 'INV-0000');
        $issued = (string) ($data['issue_date'] ?? date('d/m/Y'));
        $text(56, 738, "Ref: {$ref}  |  Issued: {$issued}", 9, false, '0.90 0.97 0.96');

        // Status badge
        $badgeBg = $isPaid ? '0.86 0.99 0.91' : (str_contains($status, 'PARTIAL') ? '1.00 0.95 0.78' : '1.00 0.89 0.89');
        $badgeFg = $isPaid ? '0.02 0.47 0.34' : (str_contains($status, 'PARTIAL') ? '0.71 0.33 0.04' : '0.73 0.11 0.11');
        $rect(448, 752, 92, 24, $badgeBg, $badgeFg);
        $text(460, 760, $status, 9, true, $badgeFg);

        // Two-column Billed To / Project Summary cards
        $rect(54, 616, 236, 90, '0.97 0.98 0.99', '0.80 0.84 0.88');
        $text(66, 690, 'BILLED TO', 8, true, '0.39 0.45 0.55');
        $text(66, 672, (string) ($data['client_name'] ?? 'Client'), 12, true, '0.06 0.09 0.16');
        $yLeft = 656;
        if (!empty($data['client_company'])) {
            $text(66, $yLeft, (string) $data['client_company'], 9, false, '0.20 0.25 0.33');
            $yLeft -= 13;
        }
        if (!empty($data['client_phone'])) {
            $text(66, $yLeft, 'Phone: ' . $data['client_phone'], 9, false, '0.28 0.33 0.41');
            $yLeft -= 13;
        }
        if (!empty($data['client_email'])) {
            $text(66, $yLeft, (string) $data['client_email'], 8, false, '0.28 0.33 0.41');
        }

        $rect(305, 616, 236, 90, '0.97 0.98 0.99', '0.80 0.84 0.88');
        $text(317, 690, 'PROJECT SUMMARY', 8, true, '0.39 0.45 0.55');
        $text(317, 672, (string) ($data['project_name'] ?? 'Project'), 12, true, '0.06 0.09 0.16');
        $text(317, 656, 'Service: ' . ($data['service_name'] ?? 'Service'), 9, true, '0.06 0.46 0.43');
        $text(317, 643, 'Frequency: ' . ($data['frequency'] ?? '-'), 9, false, '0.28 0.33 0.41');
        $dateLine = $isDue && !empty($data['due_date'])
            ? 'Due Date: ' . $data['due_date']
            : (($data['start_date'] ?? '-') . ' to ' . ($data['project_due_date'] ?? '-'));
        $text(317, 630, $dateLine, 9, $isDue, $isDue ? '0.73 0.11 0.11' : '0.28 0.33 0.41');

        // Line items table
        $y = 582;
        $rect(54, $y, 487, 24, '0.93 0.95 0.96', '0.80 0.84 0.88');
        $text(62, $y + 8, 'DATE', 8, true, '0.20 0.25 0.33');
        $text(146, $y + 8, 'DESCRIPTION / CYCLE', 8, true, '0.20 0.25 0.33');
        $text(334, $y + 8, 'FREQUENCY', 8, true, '0.20 0.25 0.33');
        $text(418, $y + 8, 'AMOUNT (INR)', 8, true, '0.20 0.25 0.33');
        $text(496, $y + 8, 'STATUS', 8, true, '0.20 0.25 0.33');

        $rows = [];
        if ($isDue) {
            $rows[] = [
                'date' => (string) ($data['due_date'] ?? '-'),
                'notes' => (string) ($data['due_label'] ?? 'Due Cycle'),
                'frequency' => (string) ($data['frequency'] ?? 'Monthly'),
                'amount' => (string) ($data['due_amount_formatted'] ?? '0.00'),
                'status' => 'DUE',
                'is_due' => true,
            ];
        } elseif (!empty($data['history']) && is_array($data['history'])) {
            $rows = array_slice($data['history'], 0, 12);
        } else {
            $rows[] = [
                'date' => (string) ($data['start_date'] ?? $issued),
                'notes' => ($data['project_name'] ?? 'Project') . ' - ' . ($data['service_name'] ?? 'Service'),
                'frequency' => (string) ($data['frequency'] ?? '-'),
                'amount' => (string) ($data['total_quoted_formatted'] ?? '0.00'),
                'status' => $status,
                'is_due' => !$isPaid,
            ];
        }

        foreach ($rows as $idx => $row) {
            $y -= 24;
            $fill = $idx % 2 === 1 ? '0.97 0.98 0.99' : '1 1 1';
            $rect(54, $y, 487, 24, $fill, '0.80 0.84 0.88');
            $text(62, $y + 8, substr((string) ($row['date'] ?? '-'), 0, 14), 8, false, '0.20 0.25 0.33');
            $text(146, $y + 8, substr((string) ($row['notes'] ?? '-'), 0, 34), 8, false, '0.20 0.25 0.33');
            $text(334, $y + 8, substr((string) ($row['frequency'] ?? ($data['frequency'] ?? '-')), 0, 12), 8, false, '0.28 0.33 0.41');
            $text(418, $y + 8, 'Rs. ' . ltrim((string) ($row['amount'] ?? '0.00'), 'Rs. '), 8, true, '0.06 0.09 0.16');
            $rDue = !empty($row['is_due']);
            $text(496, $y + 8, substr((string) ($row['status'] ?? 'PAID'), 0, 12), 8, true, $rDue ? '0.73 0.11 0.11' : '0.02 0.47 0.34');
        }

        // Balanced 2-column summary section
        $sumY = max(120, $y - 98);
        $upi = (string) ($data['upi_id'] ?? 'tantrata@upi');
        $hasBalance = !$isPaid && ((float) ($data['due_amount'] ?? 0) > 0);

        $rect(54, $sumY, 236, 78, $hasBalance ? '0.94 0.99 0.98' : '0.93 0.99 0.96', $hasBalance ? '0.37 0.92 0.83' : '0.53 0.94 0.67');
        if ($hasBalance) {
            $text(66, $sumY + 58, 'PAY VIA UPI', 8, true, '0.06 0.46 0.43');
            $text(66, $sumY + 40, $upi, 11, true, '0.06 0.46 0.43');
            $text(66, $sumY + 22, "Mention Ref {$ref} in UPI remarks.", 8, false, '0.28 0.33 0.41');
        } else {
            $text(66, $sumY + 58, 'PAYMENT STATUS', 8, true, '0.02 0.47 0.34');
            $text(66, $sumY + 40, 'Paid in Full - Thank You!', 11, true, '0.02 0.47 0.34');
            $text(66, $sumY + 22, "Invoice Ref: {$ref}", 8, false, '0.28 0.33 0.41');
        }

        $rect(305, $sumY, 236, 78, '0.97 0.98 0.99', '0.80 0.84 0.88');
        if ($isDue) {
            $rect(305, $sumY, 236, 78, '1.00 0.95 0.95', '0.99 0.65 0.65');
            $text(317, $sumY + 50, 'DUE AMOUNT', 9, true, '0.60 0.11 0.11');
            $text(317, $sumY + 26, 'Rs. ' . ($data['due_amount_formatted'] ?? '0.00'), 16, true, '0.73 0.11 0.11');
        } else {
            $text(317, $sumY + 58, 'Total Quoted:', 9, false, '0.28 0.33 0.41');
            $text(435, $sumY + 58, 'Rs. ' . ($data['total_quoted_formatted'] ?? '0.00'), 9, true, '0.06 0.09 0.16');
            $line(305, $sumY + 50, 541, $sumY + 50);
            $text(317, $sumY + 34, 'Total Paid:', 9, true, '0.02 0.47 0.34');
            $text(435, $sumY + 34, 'Rs. ' . ($data['total_paid_formatted'] ?? '0.00'), 9, true, '0.02 0.47 0.34');
            $line(305, $sumY + 26, 541, $sumY + 26);
            $balColor = $hasBalance ? '0.73 0.11 0.11' : '0.02 0.47 0.34';
            $text(317, $sumY + 9, 'Balance Due:', 10, true, $balColor);
            $text(435, $sumY + 9, 'Rs. ' . ($data['remaining_formatted'] ?? '0.00'), 10, true, $balColor);
        }

        // Footer
        $line(54, 82, 541, 82);
        $contact = !empty($data['admin_contact']) ? '  |  Contact: ' . $data['admin_contact'] : '';
        $text(54, 64, "Thank you for your business!  |  Tantrata Solution Pvt. Ltd.{$contact}", 8, false, '0.39 0.45 0.55');

        $stream = implode("\n", $ops);
        $len = strlen($stream);

        $objects = [];
        $objects[] = "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj";
        $objects[] = "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj";
        $objects[] = "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj";
        $objects[] = "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj";
        $objects[] = "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj";
        $objects[] = "6 0 obj << /Length {$len} >> stream\n{$stream}\nendstream endobj";

        $pdf = "%PDF-1.4\n";
        $offsets = [0];
        foreach ($objects as $obj) {
            $offsets[] = strlen($pdf);
            $pdf .= $obj . "\n";
        }
        $xrefPos = strlen($pdf);
        $count = count($objects) + 1;
        $pdf .= "xref\n0 {$count}\n0000000000 65535 f \n";
        for ($i = 1; $i < $count; $i++) {
            $pdf .= sprintf("%010d 00000 n \n", $offsets[$i]);
        }
        $pdf .= "trailer << /Size {$count} /Root 1 0 R >>\nstartxref\n{$xrefPos}\n%%EOF";

        return $pdf;
    }

    private static function toAscii(string $str): string
    {
        $converted = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $str);
        return $converted !== false ? $converted : preg_replace('/[^\x20-\x7E]/', '', $str);
    }

    private static function pdfEscape(string $str): string
    {
        return str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $str);
    }
}
