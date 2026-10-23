// Retained to explain migration for older installations; account roles no longer grant access.
console.error('Account-based admin access has been removed. Use: node scripts/admin-token.js rotate, then restart and unlock /#admin with ADMIN_TOKEN from .env.');
process.exitCode = 1;
