<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>{{ $project_name }} — Invoice</title>
</head>
<body style="margin:0;padding:24px;background:#EEF2F6;font-family:Arial,Helvetica,sans-serif;color:#1E293B;">
  @php
    $statusText = strtoupper($invoice_status ?? (!empty($is_paid_invoice) ? 'FULL PAID' : (!empty($is_due_invoice) ? 'DUE' : 'UNPAID')));
    $statusBg = str_contains($statusText, 'FULL') || $statusText === 'PAID' ? '#DCFCE7' : (str_contains($statusText, 'PARTIAL') ? '#FEF3C7' : '#FEE2E2');
    $statusFg = str_contains($statusText, 'FULL') || $statusText === 'PAID' ? '#047857' : (str_contains($statusText, 'PARTIAL') ? '#B45309' : '#B91C1C');
    $statusBd = str_contains($statusText, 'FULL') || $statusText === 'PAID' ? '#6EE7B7' : (str_contains($statusText, 'PARTIAL') ? '#FCD34D' : '#FCA5A5');
    $headingText = !empty($is_paid_invoice) ? 'PAID INVOICE' : (!empty($is_due_invoice) ? 'DUE INVOICE' : ($is_single_entry ? 'PAYMENT UPDATE' : 'INVOICE SUMMARY'));
    $hasBalance = empty($is_paid_invoice) && ((float) ($due_amount ?? 0) > 0);
  @endphp
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:0 auto;background:#FFFFFF;border:1px solid #CBD5E1;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="background:#0F766E;padding:20px 24px;color:#FFFFFF;border-bottom:4px solid #14B8A6;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td>
              <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#CCFBF1;">Tantrata Solution Pvt. Ltd.</div>
              <div style="font-size:21px;font-weight:800;margin-top:4px;">{{ $headingText }}</div>
              <div style="font-size:12px;margin-top:4px;color:#E6F7F5;">Ref: {{ $invoice_ref ?? '-' }} &bull; Issued: {{ $issue_date ?? date('d/m/Y') }}</div>
            </td>
            <td align="right" valign="middle">
              <span style="display:inline-block;background:{{ $statusBg }};color:{{ $statusFg }};border:1px solid {{ $statusBd }};padding:5px 14px;border-radius:999px;font-size:11px;font-weight:800;letter-spacing:0.06em;">{{ $statusText }}</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:22px 24px;font-size:13px;line-height:1.55;">
        <p style="margin:0 0 14px;">Hello <strong>{{ $client_name }}</strong>,</p>

        <table role="presentation" width="100%" cellspacing="0" cellpadding="10" style="border-collapse:separate;border-spacing:8px 0;margin:0 -8px 18px;">
          <tr>
            <td width="50%" valign="top" style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;">
              <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#64748B;letter-spacing:0.05em;margin-bottom:4px;">Billed To</div>
              <div style="font-size:14px;font-weight:700;color:#0F172A;">{{ $client_name }}</div>
              @if(!empty($client_company))<div style="color:#334155;">{{ $client_company }}</div>@endif
              @if(!empty($client_phone))<div style="color:#475569;">{{ $client_phone }}</div>@endif
              @if(!empty($client_email))<div style="color:#475569;">{{ $client_email }}</div>@endif
            </td>
            <td width="50%" valign="top" style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;">
              <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#64748B;letter-spacing:0.05em;margin-bottom:4px;">Project Summary</div>
              <div style="font-size:14px;font-weight:700;color:#0F172A;">{{ $project_name }}</div>
              <div style="color:#0F766E;font-weight:600;">{{ $service_name }}</div>
              <div style="color:#475569;">Cycle: {{ $frequency ?? '-' }}</div>
              @if(!empty($is_due_invoice) && !empty($due_date))
                <div style="color:#B91C1C;font-weight:700;">Due Date: {{ $due_date }}</div>
              @elseif(!empty($start_date) || !empty($project_due_date))
                <div style="color:#475569;">{{ $start_date ?? '-' }} &rarr; {{ $project_due_date ?? '-' }}</div>
              @endif
            </td>
          </tr>
        </table>

        @if(!empty($is_due_invoice))
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #CBD5E1;font-size:12.5px;margin-bottom:18px;">
          <thead>
            <tr style="background:#E2E8F0;color:#334155;text-transform:uppercase;font-size:11px;">
              <th align="left" style="padding:10px 12px;border-bottom:1.5px solid #CBD5E1;">Due Date</th>
              <th align="left" style="padding:10px 12px;border-bottom:1.5px solid #CBD5E1;">Billing Cycle</th>
              <th align="right" style="padding:10px 12px;border-bottom:1.5px solid #CBD5E1;">Due Amount</th>
              <th align="center" style="padding:10px 12px;border-bottom:1.5px solid #CBD5E1;">Status</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;">{{ $due_date ?? '-' }}</td>
              <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;font-weight:600;">{{ $due_label ?? '-' }}</td>
              <td align="right" style="padding:10px 12px;border-bottom:1px solid #CBD5E1;font-weight:800;color:#B91C1C;">&#8377;{{ $due_amount_formatted }}</td>
              <td align="center" style="padding:10px 12px;border-bottom:1px solid #CBD5E1;color:#B91C1C;font-weight:700;">DUE</td>
            </tr>
          </tbody>
        </table>
        @elseif(!empty($history))
        <div style="font-size:11px;font-weight:800;color:#334155;margin:12px 0 6px;text-transform:uppercase;letter-spacing:0.05em;">Payment / Billing Breakdown</div>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #CBD5E1;font-size:12px;margin-bottom:18px;">
          <thead>
            <tr style="background:#E2E8F0;color:#334155;text-transform:uppercase;font-size:10.5px;">
              <th align="left" style="padding:9px 10px;border-bottom:1.5px solid #CBD5E1;">Date</th>
              <th align="left" style="padding:9px 10px;border-bottom:1.5px solid #CBD5E1;">Description / Cycle</th>
              <th align="left" style="padding:9px 10px;border-bottom:1.5px solid #CBD5E1;">Frequency</th>
              <th align="right" style="padding:9px 10px;border-bottom:1.5px solid #CBD5E1;">Amount</th>
              <th align="center" style="padding:9px 10px;border-bottom:1.5px solid #CBD5E1;">Status</th>
            </tr>
          </thead>
          <tbody>
            @foreach($history as $idx => $row)
            <tr style="background:{{ $idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF' }};">
              <td style="padding:9px 10px;border-bottom:1px solid #CBD5E1;white-space:nowrap;">{{ $row['date'] }}</td>
              <td style="padding:9px 10px;border-bottom:1px solid #CBD5E1;color:#334155;">{{ $row['notes'] }}</td>
              <td style="padding:9px 10px;border-bottom:1px solid #CBD5E1;color:#475569;">{{ $row['frequency'] ?? ($frequency ?? '-') }}</td>
              <td align="right" style="padding:9px 10px;border-bottom:1px solid #CBD5E1;font-weight:700;white-space:nowrap;">&#8377;{{ $row['amount'] }}</td>
              <td align="center" style="padding:9px 10px;border-bottom:1px solid #CBD5E1;color:{{ !empty($row['is_due']) ? '#B91C1C' : '#047857' }};font-weight:700;white-space:nowrap;">{{ $row['status'] }}</td>
            </tr>
            @endforeach
          </tbody>
        </table>
        @endif

        <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;margin-bottom:16px;font-size:13px;">
          @if(!empty($is_due_invoice))
          <tr>
            <td style="color:#475569;font-weight:600;">Due Amount for {{ $due_label ?? 'This Cycle' }}</td>
            <td align="right" style="font-weight:800;font-size:15px;color:#B91C1C;">&#8377;{{ $due_amount_formatted }}</td>
          </tr>
          @else
          <tr>
            <td style="color:#475569;border-bottom:1px solid #CBD5E1;">Total Quoted</td>
            <td align="right" style="font-weight:700;border-bottom:1px solid #CBD5E1;">&#8377;{{ $total_quoted_formatted }}</td>
          </tr>
          <tr>
            <td style="color:#047857;border-bottom:1px solid #CBD5E1;">Total Paid</td>
            <td align="right" style="font-weight:700;color:#047857;border-bottom:1px solid #CBD5E1;">&#8377;{{ $total_paid_formatted ?? $total_quoted_formatted }}</td>
          </tr>
          <tr>
            <td style="color:{{ $hasBalance ? '#B91C1C' : '#047857' }};font-weight:700;">Balance Due</td>
            <td align="right" style="font-weight:800;font-size:15px;color:{{ $hasBalance ? '#B91C1C' : '#047857' }};">&#8377;{{ $remaining_formatted ?? $due_amount_formatted }}</td>
          </tr>
          @endif
        </table>

        @if($hasBalance && !empty($upi_id))
        <div style="background:#E6F7F5;border:1px solid #5EEAD4;border-radius:8px;padding:12px 14px;margin-bottom:16px;font-size:12.5px;color:#0F766E;">
          <strong>Pay via UPI:</strong> {{ $upi_id }}
        </div>
        @endif

        <p style="margin:14px 0 4px;color:#334155;">Thank you for your business! Please reach out if you have any questions &#128522;</p>
        <p style="margin:0;font-weight:700;color:#0F766E;">Tantrata Solution Pvt. Ltd.</p>
        @if(!empty($admin_contact))
        <p style="margin:4px 0 0;color:#475569;font-size:12px;">Contact: {{ $admin_contact }}</p>
        @endif
      </td>
    </tr>
  </table>
</body>
</html>
