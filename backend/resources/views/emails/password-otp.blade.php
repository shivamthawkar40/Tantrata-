<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Password Reset OTP</title>
</head>
<body style="font-family: Arial, Helvetica, sans-serif; background: #EEF2F6; color: #1E293B; padding: 24px 14px; margin: 0;">
  <div style="max-width: 520px; margin: 0 auto; background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 12px; overflow: hidden;">
    <div style="background: #0F766E; color: #FFFFFF; padding: 18px 24px;">
      <div style="font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #CCFBF1; font-weight: 700;">
        Tantrata CRM &amp; Billing
      </div>
      <h2 style="margin: 4px 0 0; font-size: 18px; font-weight: 700; color: #FFFFFF;">Password Reset Verification</h2>
    </div>
    <div style="padding: 22px 24px;">
      <p style="margin: 0 0 12px; font-size: 14px; color: #334155;">
        Hello <strong>{{ $user->name }}</strong>,
      </p>
      <p style="margin: 0 0 18px; font-size: 14px; color: #334155; line-height: 1.5;">
        Use the 6-digit verification code below to reset your Tantrata CRM password. This code will expire in <strong>{{ $expiryMinutes }} minutes</strong>.
      </p>

      <div style="text-align: center; margin: 18px 0; padding: 16px; background: #F0FDFA; border: 1.5px dashed #14B8A6; border-radius: 10px;">
        <div style="font-size: 30px; font-weight: 800; letter-spacing: 8px; color: #0F766E; font-family: 'Courier New', monospace;">
          {{ $otp }}
        </div>
      </div>

      <p style="margin: 16px 0 0; font-size: 12.5px; color: #64748B; line-height: 1.45;">
        If you did not request a password reset, you can safely ignore this email. Your account remains secure.
      </p>
      <p style="margin: 14px 0 0; font-size: 12px; color: #64748B;">
        Regards,<br><strong>Tantrata Solution Pvt. Ltd.</strong>
      </p>
    </div>
  </div>
</body>
</html>
