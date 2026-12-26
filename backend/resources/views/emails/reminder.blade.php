<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Tantrata Reminder</title>
</head>
<body style="font-family: Inter, Arial, sans-serif; background: #EBE4DC; color: #232321; padding: 28px; margin: 0;">
  <div style="max-width: 580px; margin: 0 auto; background: #F5F1EC; border: 1px solid #D8CFC6; border-radius: 16px; overflow: hidden;">
    <div style="background: #232321; color: #EBE4DC; padding: 20px 26px; border-bottom: 3px solid #C8A97E;">
      <div style="font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #C8A97E; font-weight: 700; margin-bottom: 4px;">
        Tantrata CRM &amp; Billing
      </div>
      <h2 style="margin: 0; font-size: 18px; font-weight: 700; color: #EBE4DC;">Admin Payment &amp; Renewal Alert</h2>
    </div>
    <div style="padding: 24px 26px;">
      <p style="margin: 0 0 16px; font-size: 16px; font-weight: 700; color: #232321;">{{ $reminder->title }}</p>
      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tr style="border-bottom: 1px solid #D8CFC6;">
          <td style="padding: 9px 0; color: #7A746E; width: 38%;">Client</td>
          <td style="padding: 9px 0; font-weight: 600; color: #232321;">{{ $reminder->client?->name ?? 'System / Admin' }}</td>
        </tr>
        <tr style="border-bottom: 1px solid #D8CFC6;">
          <td style="padding: 9px 0; color: #7A746E;">Category</td>
          <td style="padding: 9px 0; color: #232321;">{{ $reminder->category }}</td>
        </tr>
        <tr style="border-bottom: 1px solid #D8CFC6;">
          <td style="padding: 9px 0; color: #7A746E;">Due Date</td>
          <td style="padding: 9px 0; font-weight: 700; color: #232321;">{{ $reminder->due_date?->format('d/m/Y') ?? '-' }}</td>
        </tr>
        <tr style="border-bottom: 1px solid #D8CFC6;">
          <td style="padding: 9px 0; color: #7A746E;">Reminder Date</td>
          <td style="padding: 9px 0; color: #232321;">{{ $reminder->reminder_date?->format('d/m/Y') ?? '-' }}</td>
        </tr>
        <tr style="border-bottom: 1px solid #D8CFC6;">
          <td style="padding: 9px 0; color: #7A746E;">Priority</td>
          <td style="padding: 9px 0;">
            <span style="display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; background: {{ $reminder->priority === 'high' ? '#EDD5D0' : '#E5D6BF' }}; color: {{ $reminder->priority === 'high' ? '#852E25' : '#232321' }};">
              {{ $reminder->priority }}
            </span>
          </td>
        </tr>
        <tr>
          <td style="padding: 9px 0; color: #7A746E;">Stage</td>
          <td style="padding: 9px 0; color: #4A4641;">{{ str_replace('_', ' ', ucfirst($stage)) }}</td>
        </tr>
      </table>
      @if($reminder->description)
        <div style="margin-top: 18px; padding: 13px 15px; background: #EBE4DC; border-left: 3px solid #C8A97E; border-radius: 8px; font-size: 13px; color: #232321; line-height: 1.55;">
          {{ $reminder->description }}
        </div>
      @endif
      <p style="margin: 20px 0 0; font-size: 12px; color: #7A746E;">
        This alert was generated automatically by Tantrata Solution Pvt. Ltd.
      </p>
    </div>
  </div>
</body>
</html>
