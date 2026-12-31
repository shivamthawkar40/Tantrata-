<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Lead Meeting Reminder</title>
</head>
<body style="font-family: Arial, Helvetica, sans-serif; background: #EEF2F6; color: #1E293B; padding: 24px 14px; margin: 0;">
  <div style="max-width: 580px; margin: 0 auto; background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 12px; overflow: hidden;">
    <div style="background: #0F766E; color: #FFFFFF; padding: 18px 24px;">
      <div style="font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #CCFBF1; font-weight: 700; margin-bottom: 4px;">
        Tantrata CRM &bull; Lead Meeting Reminder
      </div>
      <h2 style="margin: 0; font-size: 18px; font-weight: 700; color: #FFFFFF;">{{ $meeting->title }}</h2>
    </div>
    <div style="padding: 20px 24px;">
      <p style="margin: 0 0 14px; font-size: 14px; color: #334155;">
        Hello <strong>{{ $staff?->name ?? 'Team Member' }}</strong>, a lead meeting has been scheduled/updated and assigned to you.
      </p>

      <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; border: 1px solid #E2E8F0;">
        <tr style="border-bottom: 1px solid #E2E8F0; background: #F8FAFC;">
          <td style="padding: 9px 12px; color: #64748B; width: 38%;">Lead Name</td>
          <td style="padding: 9px 12px; font-weight: 700; color: #0F172A;">{{ $lead->name }}{{ $lead->company_name ? ' (' . $lead->company_name . ')' : '' }}</td>
        </tr>
        <tr style="border-bottom: 1px solid #E2E8F0;">
          <td style="padding: 9px 12px; color: #64748B;">Lead Phone</td>
          <td style="padding: 9px 12px; font-weight: 600; color: #1E293B;">{{ $lead->phone }}</td>
        </tr>
        <tr style="border-bottom: 1px solid #E2E8F0; background: #F8FAFC;">
          <td style="padding: 9px 12px; color: #64748B;">Requested Service</td>
          <td style="padding: 9px 12px; font-weight: 700; color: #0F766E;">{{ $serviceDisplay }}</td>
        </tr>
        <tr style="border-bottom: 1px solid #E2E8F0;">
          <td style="padding: 9px 12px; color: #64748B;">Costing / Quote</td>
          <td style="padding: 9px 12px; font-weight: 700; color: #047857;">{{ $costingDisplay }}</td>
        </tr>
        <tr style="border-bottom: 1px solid #E2E8F0; background: #F8FAFC;">
          <td style="padding: 9px 12px; color: #64748B;">Date &amp; Time</td>
          <td style="padding: 9px 12px; font-weight: 700; color: #0F172A;">{{ $formattedDate }} &bull; {{ $formattedTime }}</td>
        </tr>
        <tr style="border-bottom: 1px solid #E2E8F0;">
          <td style="padding: 9px 12px; color: #64748B;">Mode / Location</td>
          <td style="padding: 9px 12px; color: #1E293B;">{{ $meeting->mode ?: 'Not specified' }}{{ $meeting->location_or_link ? ' — ' . $meeting->location_or_link : '' }}</td>
        </tr>
        <tr style="border-bottom: 1px solid #E2E8F0; background: #F8FAFC;">
          <td style="padding: 9px 12px; color: #64748B;">Status</td>
          <td style="padding: 9px 12px; font-weight: 700; color: #0369A1;">{{ $meeting->status }}</td>
        </tr>
        <tr>
          <td style="padding: 9px 12px; color: #64748B; vertical-align: top;">Agenda / Notes</td>
          <td style="padding: 9px 12px; color: #334155; line-height: 1.5;">{{ $meeting->notes ?: $lead->notes ?: '-' }}</td>
        </tr>
      </table>

      <div style="margin-top: 20px; text-align: center;">
        <a href="{{ $leadsUrl }}" style="display: inline-block; padding: 10px 22px; background: #0F766E; color: #FFFFFF; text-decoration: none; font-size: 13.5px; font-weight: 700; border-radius: 8px;">
          Open Lead Generation
        </a>
      </div>

      <p style="margin: 18px 0 0; font-size: 11.5px; color: #64748B; text-align: center;">
        Regards, Tantrata Solution Pvt. Ltd.
      </p>
    </div>
  </div>
</body>
</html>
