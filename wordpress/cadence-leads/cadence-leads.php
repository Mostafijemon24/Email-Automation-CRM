<?php
/**
 * Plugin Name: Cadence Lead Capture
 * Description: Sends any public form submission on this WordPress site into Cadence CRM.
 * Version: 1.2.0
 * Author: Avonix AI
 * License: GPL-2.0-or-later
 * Text Domain: cadence-leads
 */

if (!defined('ABSPATH')) {
    exit;
}

define('CADENCE_LEADS_VERSION', '1.2.0');
define('CADENCE_LEADS_FILE', __FILE__);
define('CADENCE_LEADS_DIR', plugin_dir_path(__FILE__));

require_once CADENCE_LEADS_DIR . 'includes/plugin.php';

Cadence_Leads_Plugin::instance();
