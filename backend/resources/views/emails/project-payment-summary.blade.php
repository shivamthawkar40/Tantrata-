<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>{{ $project_name }} — Payment Summary</title>
</head>
<body style="margin:0;padding:24px;background:#F4FBFB;font-family:Arial,Helvetica,sans-serif;color:#1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #BCE6E2;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="background:linear-gradient(135deg,#1CA99F 0%,#0F766E 100%);padding:18px 24px;color:#FFFFFF;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td>
              <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;opacity:0.9;">Tantrata Solution Pvt. Ltd.</div>
              <div style="font-size:20px;font-weight:700;margin-top:4px;">{{ !empty($is_paid_invoice) ? 'Paid Invoice' : ($is_single_entry ? 'Payment / Due Notice' : 'Invoice & Payment Summary') }}</div>
            </td>
            @if(!empty($is_paid_invoice))
            <td align="right" valign="middle">
              <span style="display:inline-block;background:#DCFCE7;color:#047857;padding:5px 12px;border-radius:999px;font-size:11px;font-weight:800;letter-spacing:0.06em;">FULL PAID</span>
            </td>
            @endif
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:22px 24px;font-size:14px;line-height:1.6;">
        <p style="margin:0 0 14px;">Hello <strong>{{ $client_name }}</strong>,</p>

        <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="background:#F7FAFA;border:1px solid #E5ECEC;border-radius:8px;margin-bottom:18px;font-size:13px;">
          @if(!empty($is_paid_invoice))
          <tr>
            <td style="color:#64748B;width:42%;border-bottom:1px solid #EDF2F2;">Invoice Ref</td>
            <td style="font-weight:700;color:#1E293B;border-bottom:1px solid #EDF2F2;">{{ $invoice_ref ?? '-' }}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #EDF2F2;">Client Name</td>
            <td style="font-weight:700;color:#1E293B;border-bottom:1px solid #EDF2F2;">{{ $client_name }}</td>
          </tr>
          @endif
          <tr>
            <td style="color:#64748B;width:42%;border-bottom:1px solid #EDF2F2;">Project Name</td>
            <td style="font-weight:700;color:#1E293B;border-bottom:1px solid #EDF2F2;">{{ $project_name }}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #EDF2F2;">Service Name</td>
            <td style="font-weight:700;color:#0F766E;border-bottom:1px solid #EDF2F2;">{{ $service_name }}</td>
          </tr>
          @if(!empty($is_paid_invoice))
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #EDF2F2;">Frequency</td>
            <td style="font-weight:700;color:#1E293B;border-bottom:1px solid #EDF2F2;">{{ $frequency ?? '-' }}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #EDF2F2;">Total Quoted</td>
            <td style="font-weight:700;color:#1E293B;border-bottom:1px solid #EDF2F2;">₹{{ $total_quoted_formatted }}</td>
          </tr>
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #EDF2F2;">Total Paid</td>
            <td style="font-weight:700;color:#059669;border-bottom:1px solid #EDF2F2;">₹{{ $total_paid_formatted ?? $total_quoted_formatted }}</td>
          </tr>
          <tr>
            <td style="color:#64748B;">Remaining</td>
            <td style="font-weight:700;color:#059669;">₹{{ $remaining_formatted ?? '0.00' }}</td>
          </tr>
          @else
          <tr>
            <td style="color:#64748B;border-bottom:1px solid #EDF2F2;">Total Quoted</td>
            <td style="font-weight:700;color:#1E293B;border-bottom:1px solid #EDF2F2;">₹{{ $total_quoted_formatted }}</td>
          </tr>
          <tr>
            <td style="color:#64748B;{{ !empty($due_label) ? 'border-bottom:1px solid #EDF2F2;' : '' }}">Due Payment</td>
            <td style="font-weight:700;color:{{ $due_amount > 0 ? '#DC2626' : '#059669' }};{{ !empty($due_label) ? 'border-bottom:1px solid #EDF2F2;' : '' }}">₹{{ $due_amount_formatted }}</td>
          </tr>
          @if(!empty($due_label))
          <tr>
            <td style="color:#64748B;">Cycle / Entry</td>
            <td style="font-weight:600;color:#1E293B;">{{ $due_label }}</td>
          </tr>
          @endif
          @endif
        </table>

        @if(!empty($history))
        <div style="font-size:13px;font-weight:700;color:#0F766E;margin:14px 0 8px;text-transform:uppercase;letter-spacing:0.04em;">Payment History</div>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="7" style="border-collapse:collapse;border:1px solid #E5ECEC;font-size:12px;margin-bottom:18px;">
          <thead>
            <tr style="background:#F7FAFA;color:#64748B;text-transform:uppercase;">
              <th align="left" style="border-bottom:1px solid #E5ECEC;">Date</th>
              <th align="right" style="border-bottom:1px solid #E5ECEC;">Amount</th>
              @if(!empty($is_paid_invoice))
              <th align="left" style="border-bottom:1px solid #E5ECEC;">Frequency</th>
              @else
              <th align="left" style="border-bottom:1px solid #E5ECEC;">Status</th>
              @endif
              <th align="left" style="border-bottom:1px solid #E5ECEC;">Notes</th>
            </tr>
          </thead>
          <tbody>
            @foreach($history as $row)
            <tr>
              <td style="border-bottom:1px solid #EDF2F2;">{{ $row['date'] }}</td>
              <td align="right" style="border-bottom:1px solid #EDF2F2;font-weight:700;">₹{{ $row['amount'] }}</td>
              @if(!empty($is_paid_invoice))
              <td style="border-bottom:1px solid #EDF2F2;color:#334155;">{{ $row['frequency'] ?? ($frequency ?? '-') }}</td>
              @else
              <td style="border-bottom:1px solid #EDF2F2;color:{{ $row['is_due'] ? '#DC2626' : '#059669' }};font-weight:600;">{{ $row['status'] }}</td>
              @endif
              <td style="border-bottom:1px solid #EDF2F2;color:#475569;">{{ $row['notes'] }}</td>
            </tr>
            @endforeach
          </tbody>
        </table>
        @endif

        <p style="margin:16px 0 6px;">Thank you for your time, have a nice day &#128522;</p>
        <p style="margin:0;font-weight:700;color:#0F766E;">By Tantrata</p>
        @if(!empty($admin_contact))
        <p style="margin:4px 0 0;color:#475569;font-size:13px;">Contact: {{ $admin_contact }}</p>
        @endif
      </td>
    </tr>
  </table>
</body>
</html>
