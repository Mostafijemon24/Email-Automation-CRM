<?php
if (!defined('WP_UNINSTALL_PLUGIN')) {
    exit;
}

delete_option('cadence_leads_settings');
