<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Tantrata Reminder</title>
</head>
<body style="font-family: Inter, Arial, sans-serif; background: #F4FBFB; color: #1E293B; padding: 28px 16px; margin: 0;">
  <div style="max-width: 560px; margin: 0 auto; background: #FFFFFF; border: 1px solid #BCE6E2; border-radius: 14px; overflow: hidden;">
    <div style="background: linear-gradient(135deg, #1CA99F 0%, #0F766E 100%); color: #FFFFFF; padding: 20px 26px;">
      <div style="font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #CCFBF1; font-weight: 700; margin-bottom: 4px;">
        Tantrata Solution Pvt. Ltd.
      </div>
      <h2 style="margin: 0; font-size: 18px; font-weight: 700; color: #FFFFFF;">Service Reminder</h2>
    </div>
    <div style="padding: 24px 26px;">
      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tr style="border-bottom: 1px solid #E5ECEC;">
          <td style="padding: 10px 0; color: #64748B; width: 38%;">Project Name</td>
          <td style="padding: 10px 0; font-weight: 600; color: #1E293B;">{{ $projectName }}</td>
        </tr>
        <tr style="border-bottom: 1px solid #E5ECEC;">
          <td style="padding: 10px 0; color: #64748B;">Service Name</td>
          <td style="padding: 10px 0; font-weight: 600; color: #0F766E;">{{ $serviceName }}</td>
        </tr>
        <tr style="border-bottom: 1px solid #E5ECEC;">
          <td style="padding: 10px 0; color: #64748B;">Due Date</td>
          <td style="padding: 10px 0; font-weight: 700; color: #1E293B;">{{ $reminder->due_date?->format('d/m/Y') ?? '-' }}</td>
        </tr>
        <tr>
          <td style="padding: 10px 0; color: #64748B; vertical-align: top;">Description</td>
          <td style="padding: 10px 0; color: #334155; line-height: 1.55;">{{ $reminder->description ?: '-' }}</td>
        </tr>
      </table>

      <p style="margin: 22px 0 0; font-size: 12px; color: #64748B; text-align: center;">
        Thank you for partnering with Tantrata Solution Pvt. Ltd.
      </p>
    </div>
  </div>
</body>
</html>
