<?php

namespace App\Console\Commands;

use App\Models\Lead;
use Illuminate\Console\Command;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

class EncryptExistingLeads extends Command
{
    protected $signature = 'leads:encrypt-existing';
    protected $description = 'Safely encrypt existing plaintext sensitive columns in the leads table (idempotent).';

    public function handle(): int
    {
        $rows = DB::table('leads')->get();
        $rowsUpdated = 0;
        $fieldsEncrypted = 0;

        foreach ($rows as $row) {
            $updates = [];

            foreach (Lead::ENCRYPTED_COLUMNS as $col) {
                if (!property_exists($row, $col) || $row->{$col} === null || $row->{$col} === '') {
                    continue;
                }

                $raw = (string) $row->{$col};
                if ($this->isAlreadyEncrypted($raw)) {
                    continue;
                }

                $updates[$col] = Crypt::encryptString($raw);
                $fieldsEncrypted++;
            }

            if (!empty($updates)) {
                DB::table('leads')->where('id', $row->id)->update($updates);
                $rowsUpdated++;
            }
        }

        $this->info("Scanned {$rows->count()} lead(s): {$rowsUpdated} row(s) updated, {$fieldsEncrypted} field(s) encrypted.");
        return self::SUCCESS;
    }

    private function isAlreadyEncrypted(string $value): bool
    {
        try {
            Crypt::decryptString($value);
            return true;
        } catch (DecryptException) {
            return false;
        } catch (\Throwable) {
            return false;
        }
    }
}
