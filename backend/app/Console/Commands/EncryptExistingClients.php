<?php

namespace App\Console\Commands;

use App\Models\Client;
use Illuminate\Console\Command;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

class EncryptExistingClients extends Command
{
    protected $signature = 'clients:encrypt-existing';

    protected $description = 'Safely encrypt plain-text sensitive client fields and backfill blind index hashes without double-encryption';

    public function handle(): int
    {
        $rows = DB::table('clients')->get();
        $updatedRows = 0;
        $encryptedFields = 0;
        $skippedFields = 0;
        $hashUpdates = 0;

        foreach ($rows as $row) {
            $updates = [];
            $plainEmail = null;
            $plainPhone = null;

            foreach (Client::ENCRYPTED_COLUMNS as $col) {
                $raw = $row->{$col} ?? null;
                if ($raw === null || $raw === '') {
                    continue;
                }

                $alreadyEncrypted = false;
                $plainValue = (string) $raw;

                try {
                    $decrypted = Crypt::decryptString((string) $raw);
                    $alreadyEncrypted = true;
                    $plainValue = $decrypted;
                    $skippedFields++;
                } catch (DecryptException) {
                    $alreadyEncrypted = false;
                }

                if ($col === 'email') {
                    $plainEmail = $plainValue;
                } elseif ($col === 'phone') {
                    $plainPhone = $plainValue;
                }

                if (!$alreadyEncrypted) {
                    $updates[$col] = Crypt::encryptString($plainValue);
                    $encryptedFields++;
                }
            }

            $expectedEmailHash = Client::hashEmail($plainEmail);
            if (($row->email_hash ?? null) !== $expectedEmailHash) {
                $updates['email_hash'] = $expectedEmailHash;
                $hashUpdates++;
            }

            $expectedPhoneHash = Client::hashPhone($plainPhone);
            if (($row->phone_hash ?? null) !== $expectedPhoneHash) {
                $updates['phone_hash'] = $expectedPhoneHash;
                $hashUpdates++;
            }

            if (!empty($updates)) {
                DB::table('clients')->where('id', $row->id)->update($updates);
                $updatedRows++;
            }
        }

        $this->info("Done. Rows scanned: {$rows->count()} | Rows updated: {$updatedRows} | Fields encrypted: {$encryptedFields} | Fields already encrypted: {$skippedFields} | Blind hashes synced: {$hashUpdates}");

        return self::SUCCESS;
    }
}
