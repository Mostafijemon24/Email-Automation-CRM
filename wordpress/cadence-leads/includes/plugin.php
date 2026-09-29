<?php
if (!defined('ABSPATH')) {
    exit;
}

final class Cadence_Leads_Plugin
{
    private static $instance = null;

    public static function instance()
    {
        if (self::$instance === null) {
            self::$instance = new self();
        }
        return self::$instance;
    }

    private function __construct()
    {
        add_action('admin_menu', array($this, 'menu'));
        add_action('admin_init', array($this, 'register'));
        add_action('wp_enqueue_scripts', array($this, 'front_assets'));
        add_shortcode('cadence_form', array($this, 'shortcode'));
        add_action('admin_post_nopriv_cadence_leads_submit', array($this, 'handle_shortcode'));
        add_action('admin_post_cadence_leads_submit', array($this, 'handle_shortcode'));
        add_action('wp_ajax_cadence_leads_capture', array($this, 'handle_generic_ajax'));
        add_action('wp_ajax_nopriv_cadence_leads_capture', array($this, 'handle_generic_ajax'));
        add_action('template_redirect', array($this, 'capture_front_post'));
        add_action('wpcf7_mail_sent', array($this, 'from_cf7'));
        add_action('wpforms_process_complete', array($this, 'from_wpforms'), 10, 4);
        add_action('gform_after_submission', array($this, 'from_gravity'), 10, 2);
        add_action('fluentform/submission_inserted', array($this, 'from_fluent'), 10, 3);
        add_action('fluentform_submission_inserted', array($this, 'from_fluent'), 10, 3);
        add_action('forminator_custom_form_submit_before_set_fields', array($this, 'from_forminator'), 10, 3);
        add_action('elementor_pro/forms/new_record', array($this, 'from_elementor'), 10, 2);
    }

    public static function defaults()
    {
        return array(
            'url' => 'https://email.avonixai.com/api/ingest/leads',
            'key' => '',
            'form' => 'Contact form',
            'source' => '',
            'category' => '',
        );
    }

    public static function settings()
    {
        $stored = get_option('cadence_leads_settings', array());
        if (!is_array($stored)) {
            $stored = array();
        }
        return array_merge(self::defaults(), $stored);
    }

    public function menu()
    {
        add_options_page(
            __('Cadence Leads', 'cadence-leads'),
            __('Cadence Leads', 'cadence-leads'),
            'manage_options',
            'cadence-leads',
            array($this, 'settings_page')
        );
    }

    public function register()
    {
        register_setting('cadence_leads', 'cadence_leads_settings', array(
            'type' => 'array',
            'sanitize_callback' => array($this, 'sanitize'),
        ));
    }

    public function sanitize($input)
    {
        $current = self::settings();
        $out = array(
            'url' => isset($input['url']) ? esc_url_raw(trim($input['url'])) : $current['url'],
            'key' => isset($input['key']) ? sanitize_text_field(trim($input['key'])) : $current['key'],
            'form' => isset($input['form']) ? sanitize_text_field(trim($input['form'])) : $current['form'],
            'source' => isset($input['source']) ? sanitize_text_field(trim($input['source'])) : '',
            'category' => isset($input['category']) ? sanitize_text_field(trim($input['category'])) : '',
        );
        if ($out['url'] === '') {
            $out['url'] = self::defaults()['url'];
        }
        if ($out['form'] === '') {
            $out['form'] = 'Contact form';
        }
        return $out;
    }

    public function settings_page()
    {
        if (!current_user_can('manage_options')) {
            return;
        }
        $s = self::settings();
        ?>
        <div class="wrap">
            <h1><?php esc_html_e('Cadence Lead Capture', 'cadence-leads'); ?></h1>
            <p><?php esc_html_e('Paste the URL and secret key from Cadence → Setup Center → Lead Sources (or Capture). After this site is connected, any public form submission — page, pop-up, or widget — is sent to Cadence. The form builder does not matter.', 'cadence-leads'); ?></p>
            <ol>
                <li><?php esc_html_e('In Cadence, connect this website and copy the ingest URL and secret key.', 'cadence-leads'); ?></li>
                <li><?php esc_html_e('Paste them below and save.', 'cadence-leads'); ?></li>
                <li><?php esc_html_e('Every public form on this site is captured automatically. Login, search, comments, and checkout are ignored.', 'cadence-leads'); ?></li>
                <li><?php esc_html_e('Optional shortcode if you want a Cadence form on a page:', 'cadence-leads'); ?> <code>[cadence_form]</code></li>
            </ol>
            <form method="post" action="options.php">
                <?php settings_fields('cadence_leads'); ?>
                <table class="form-table" role="presentation">
                    <tr>
                        <th scope="row"><label for="cadence_leads_url"><?php esc_html_e('Cadence URL', 'cadence-leads'); ?></label></th>
                        <td><input class="regular-text" id="cadence_leads_url" name="cadence_leads_settings[url]" type="url" value="<?php echo esc_attr($s['url']); ?>" required></td>
                    </tr>
                    <tr>
                        <th scope="row"><label for="cadence_leads_key"><?php esc_html_e('Secret key', 'cadence-leads'); ?></label></th>
                        <td><input class="regular-text" id="cadence_leads_key" name="cadence_leads_settings[key]" type="password" value="<?php echo esc_attr($s['key']); ?>" autocomplete="off"></td>
                    </tr>
                    <tr>
                        <th scope="row"><label for="cadence_leads_form"><?php esc_html_e('Form name in Cadence', 'cadence-leads'); ?></label></th>
                        <td>
                            <input class="regular-text" id="cadence_leads_form" name="cadence_leads_settings[form]" type="text" value="<?php echo esc_attr($s['form']); ?>">
                            <p class="description"><?php esc_html_e('Must match the form name you typed when connecting the website in Cadence (for example Contact form).', 'cadence-leads'); ?></p>
                        </td>
                    </tr>
                    <tr>
                        <th scope="row"><label for="cadence_leads_source"><?php esc_html_e('Lead source (optional)', 'cadence-leads'); ?></label></th>
                        <td>
                            <input class="regular-text" id="cadence_leads_source" name="cadence_leads_settings[source]" type="text" value="<?php echo esc_attr($s['source']); ?>" placeholder="<?php esc_attr_e('Leave blank to use the source mapped in Cadence', 'cadence-leads'); ?>">
                        </td>
                    </tr>
                    <tr>
                        <th scope="row"><label for="cadence_leads_category"><?php esc_html_e('Category (optional)', 'cadence-leads'); ?></label></th>
                        <td>
                            <input class="regular-text" id="cadence_leads_category" name="cadence_leads_settings[category]" type="text" value="<?php echo esc_attr($s['category']); ?>" placeholder="<?php esc_attr_e('Logo Design', 'cadence-leads'); ?>">
                            <p class="description"><?php esc_html_e('Must match a Cadence category name. If it does not exist yet, Cadence will create it. Leave blank to use the category linked to this website.', 'cadence-leads'); ?></p>
                        </td>
                    </tr>
                </table>
                <?php submit_button(); ?>
            </form>
        </div>
        <?php
    }

    public function front_assets()
    {
        $s = self::settings();
        if ($s['key'] !== '') {
            wp_enqueue_script(
                'cadence-leads-capture',
                plugins_url('assets/capture.js', CADENCE_LEADS_FILE),
                array(),
                CADENCE_LEADS_VERSION,
                true
            );
            wp_localize_script('cadence-leads-capture', 'CadenceLeads', array(
                'ajax' => admin_url('admin-ajax.php'),
                'nonce' => wp_create_nonce('cadence_leads_capture'),
            ));
        }
        if (!is_singular()) {
            return;
        }
        $post = get_post();
        if (!$post || !has_shortcode($post->post_content, 'cadence_form')) {
            return;
        }
        wp_register_style('cadence-leads-form', false, array(), CADENCE_LEADS_VERSION);
        wp_enqueue_style('cadence-leads-form');
        wp_add_inline_style(
            'cadence-leads-form',
            '.cadence-leads-form{max-width:480px;display:grid;gap:12px;font-family:inherit}'
            . '.cadence-leads-form label{font-size:13px;font-weight:600}'
            . '.cadence-leads-form input,.cadence-leads-form textarea{width:100%;padding:10px 12px;border:1px solid #d3dae1;border-radius:8px;font:inherit;box-sizing:border-box}'
            . '.cadence-leads-form button{padding:10px 16px;border:0;border-radius:8px;background:#4f46e5;color:#fff;font-weight:600;cursor:pointer}'
            . '.cadence-leads-ok{color:#16a34a;font-size:14px}'
            . '.cadence-leads-err{color:#dc2626;font-size:14px}'
        );
    }

    public function shortcode()
    {
        $sent = isset($_GET['cadence']) ? sanitize_key(wp_unslash($_GET['cadence'])) : '';
        ob_start();
        ?>
        <form class="cadence-leads-form" method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
            <?php if ($sent === 'ok') : ?>
                <p class="cadence-leads-ok"><?php esc_html_e('Thanks. We received your message.', 'cadence-leads'); ?></p>
            <?php elseif ($sent === 'err') : ?>
                <p class="cadence-leads-err"><?php esc_html_e('Could not send. Please try again or call us.', 'cadence-leads'); ?></p>
            <?php endif; ?>
            <input type="hidden" name="action" value="cadence_leads_submit">
            <?php wp_nonce_field('cadence_leads_submit'); ?>
            <div>
                <label for="cadence_name"><?php esc_html_e('Name', 'cadence-leads'); ?></label>
                <input id="cadence_name" name="name" type="text" required>
            </div>
            <div>
                <label for="cadence_email"><?php esc_html_e('Email', 'cadence-leads'); ?></label>
                <input id="cadence_email" name="email" type="email">
            </div>
            <div>
                <label for="cadence_phone"><?php esc_html_e('Phone', 'cadence-leads'); ?></label>
                <input id="cadence_phone" name="phone" type="tel">
            </div>
            <div>
                <label for="cadence_message"><?php esc_html_e('Message', 'cadence-leads'); ?></label>
                <textarea id="cadence_message" name="message" rows="4"></textarea>
            </div>
            <button type="submit"><?php esc_html_e('Send', 'cadence-leads'); ?></button>
        </form>
        <?php
        return ob_get_clean();
    }

    public function handle_shortcode()
    {
        if (!isset($_POST['_wpnonce']) || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['_wpnonce'])), 'cadence_leads_submit')) {
            wp_die(esc_html__('Invalid submission.', 'cadence-leads'));
        }
        $ok = $this->send(array(
            'name' => isset($_POST['name']) ? sanitize_text_field(wp_unslash($_POST['name'])) : '',
            'email' => isset($_POST['email']) ? sanitize_email(wp_unslash($_POST['email'])) : '',
            'phone' => isset($_POST['phone']) ? sanitize_text_field(wp_unslash($_POST['phone'])) : '',
            'message' => isset($_POST['message']) ? sanitize_textarea_field(wp_unslash($_POST['message'])) : '',
        ));
        $back = wp_get_referer() ? wp_get_referer() : home_url('/');
        $back = add_query_arg('cadence', $ok ? 'ok' : 'err', $back);
        wp_safe_redirect($back);
        exit;
    }

    public function from_cf7($contact_form)
    {
        if (!class_exists('WPCF7_Submission')) {
            return;
        }
        $submission = WPCF7_Submission::get_instance();
        if (!$submission) {
            return;
        }
        $posted = $submission->get_posted_data();
        if (!is_array($posted)) {
            return;
        }
        $this->send($this->map_flat($posted, $contact_form->title()));
    }

    public function from_wpforms($fields)
    {
        $flat = array();
        if (is_array($fields)) {
            foreach ($fields as $field) {
                $type = isset($field['type']) ? $field['type'] : '';
                $val = isset($field['value']) ? $field['value'] : '';
                $name = isset($field['name']) ? strtolower($field['name']) : '';
                if ($type === 'name' || strpos($name, 'name') !== false) {
                    $flat['name'] = $val;
                } elseif ($type === 'email' || strpos($name, 'email') !== false) {
                    $flat['email'] = $val;
                } elseif ($type === 'phone' || strpos($name, 'phone') !== false || strpos($name, 'tel') !== false) {
                    $flat['phone'] = $val;
                } elseif ($type === 'textarea' || strpos($name, 'message') !== false) {
                    $flat['message'] = $val;
                }
            }
        }
        $this->send($this->map_flat($flat, 'WPForms'));
    }

    public function from_gravity($entry, $form)
    {
        $flat = array();
        if (empty($form['fields']) || !is_array($form['fields'])) {
            return;
        }
        foreach ($form['fields'] as $field) {
            $id = isset($field->id) ? (string) $field->id : '';
            $type = isset($field->type) ? $field->type : '';
            $val = isset($entry[$id]) ? $entry[$id] : '';
            if ($type === 'name') {
                $first = isset($entry[$id . '.3']) ? $entry[$id . '.3'] : '';
                $last = isset($entry[$id . '.6']) ? $entry[$id . '.6'] : '';
                $val = trim($first . ' ' . $last);
                if ($val === '') {
                    $val = isset($entry[$id]) ? $entry[$id] : '';
                }
            }
            $flat[$type] = $val;
            if (isset($field->label)) {
                $flat[strtolower($field->label)] = $val;
            }
        }
        $title = isset($form['title']) ? $form['title'] : 'Gravity Forms';
        $this->send($this->map_flat($flat, $title));
    }

    public function from_fluent($insertId, $formData)
    {
        if (!is_array($formData)) {
            return;
        }
        $this->send($this->map_flat($formData, 'Fluent Form'));
    }

    public function from_forminator($entry, $form_id, $field_data_array)
    {
        $flat = array();
        if (is_array($field_data_array)) {
            foreach ($field_data_array as $field) {
                if (!is_array($field)) {
                    continue;
                }
                $name = isset($field['name']) ? (string) $field['name'] : '';
                $type = isset($field['field_type']) ? (string) $field['field_type'] : '';
                $val = $this->flatten_value(isset($field['value']) ? $field['value'] : '');
                if ($name !== '') {
                    $flat[$name] = $val;
                }
                if ($type !== '') {
                    $flat[$type] = $val;
                }
            }
        }
        if (empty($flat) && isset($_POST) && is_array($_POST)) {
            foreach ($_POST as $key => $val) {
                if (!is_string($key) || !preg_match('/^(name|email|phone|text|textarea|message)-\d+/', $key)) {
                    continue;
                }
                $flat[$key] = $this->flatten_value($val);
            }
        }
        $title = 'Forminator';
        $maybe = get_the_title((int) $form_id);
        if (is_string($maybe) && $maybe !== '') {
            $title = $maybe;
        }
        $this->send($this->map_flat($flat, $title));
    }

    public function from_elementor($record)
    {
        if (!is_object($record) || !method_exists($record, 'get')) {
            return;
        }
        $raw = $record->get('fields');
        $flat = array();
        if (is_array($raw)) {
            foreach ($raw as $field) {
                if (!is_array($field)) {
                    continue;
                }
                $val = isset($field['value']) ? $field['value'] : '';
                if (isset($field['type'])) {
                    $flat[$field['type']] = $val;
                }
                if (isset($field['id'])) {
                    $flat[$field['id']] = $val;
                }
                if (isset($field['title'])) {
                    $flat[strtolower((string) $field['title'])] = $val;
                }
            }
        }
        $this->send($this->map_flat($flat, 'Elementor'));
    }

    public function handle_generic_ajax()
    {
        if (!isset($_POST['nonce']) || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['nonce'])), 'cadence_leads_capture')) {
            wp_send_json_error(array('message' => 'invalid'), 403);
        }
        $this->send(array(
            'name' => isset($_POST['name']) ? sanitize_text_field(wp_unslash($_POST['name'])) : '',
            'email' => isset($_POST['email']) ? sanitize_email(wp_unslash($_POST['email'])) : '',
            'phone' => isset($_POST['phone']) ? sanitize_text_field(wp_unslash($_POST['phone'])) : '',
            'message' => isset($_POST['message']) ? sanitize_textarea_field(wp_unslash($_POST['message'])) : '',
        ));
        wp_send_json_success();
    }

    public function capture_front_post()
    {
        if (is_admin() || wp_doing_ajax() || (function_exists('wp_doing_cron') && wp_doing_cron())) {
            return;
        }
        if (!isset($_SERVER['REQUEST_METHOD']) || strtoupper((string) $_SERVER['REQUEST_METHOD']) !== 'POST') {
            return;
        }
        $lead = $this->extract_lead_from_request($_POST);
        if ($lead) {
            $this->send($lead);
        }
    }

    private function extract_lead_from_request($data)
    {
        if (!is_array($data) || $this->looks_like_internal($data)) {
            return null;
        }
        $flat = $this->flatten_post($data);
        $mapped = $this->scan_guess($flat, $this->map_flat($flat, 'Website form'));
        if ($mapped['name'] === '' && $mapped['email'] === '' && $mapped['phone'] === '') {
            return null;
        }
        return $mapped;
    }

    private function flatten_post($data, $prefix = '')
    {
        $out = array();
        foreach ($data as $key => $val) {
            $name = $prefix === '' ? (string) $key : $prefix . '-' . $key;
            if (is_array($val)) {
                $out = array_merge($out, $this->flatten_post($val, $name));
                continue;
            }
            $out[$name] = $val;
        }
        return $out;
    }

    private function looks_like_internal($data)
    {
        if (isset($data['pwd']) || isset($data['log']) || isset($data['user_pass'])) {
            return true;
        }
        if (isset($data['comment_post_ID']) || isset($data['comment'])) {
            return true;
        }
        if (isset($data['woocommerce-process-checkout-nonce']) || isset($data['payment_method']) || isset($data['add-to-cart'])) {
            return true;
        }
        if (isset($data['card_number']) || isset($data['card-number']) || isset($data['cvc']) || isset($data['cvv'])) {
            return true;
        }
        $action = isset($data['action']) ? (string) $data['action'] : '';
        $skip = array(
            'heartbeat',
            'cadence_leads_submit',
            'cadence_leads_capture',
            'forminator_get_nonce',
            'logged-in',
            'query-attachments',
            'save-widget',
            'destroy-sessions',
            'oembed-cache',
        );
        return in_array($action, $skip, true);
    }

    private function is_skip_key($key)
    {
        return (bool) preg_match('/password|passwd|\bpwd\b|card_number|card-number|\bcvv\b|\bcvc\b|nonce|_wpnonce|recaptcha|captcha|honeypot|^action$|form_id|page_id|render_id|current_url|consent|gdpr|woocommerce|user_pass|cookie/i', (string) $key);
    }

    private function scan_guess($flat, $mapped)
    {
        foreach ($flat as $key => $val) {
            if ($this->is_skip_key($key)) {
                continue;
            }
            $v = trim(wp_strip_all_tags($this->flatten_value($val)));
            if ($v === '') {
                continue;
            }
            $k = strtolower((string) $key);
            if ($mapped['email'] === '' && is_email($v)) {
                $mapped['email'] = $v;
            }
            if ($mapped['phone'] === '' && (strpos($k, 'phone') !== false || strpos($k, 'mobile') !== false || strpos($k, 'tel') !== false)) {
                $mapped['phone'] = $v;
            }
            if ($mapped['name'] === '' && preg_match('/(^|[-_])name($|[-_\d])/', $k) && strpos($k, 'user') === false && strpos($k, 'file') === false) {
                $mapped['name'] = $v;
            }
            if ($mapped['message'] === '' && (strpos($k, 'message') !== false || strpos($k, 'textarea') !== false || preg_match('/^text-\d+$/', $k))) {
                $mapped['message'] = $v;
            }
        }
        return $mapped;
    }

    private function map_flat($data, $fallback_form)
    {
        $name = $this->pick($data, array('name', 'your-name', 'full-name', 'fullname', 'your-first-name', 'first-name', 'first_name'));
        $last = $this->pick($data, array('last-name', 'your-last-name', 'last_name', 'lastname'));
        if ($name !== '' && $last !== '' && strpos($name, $last) === false) {
            $name = trim($name . ' ' . $last);
        }
        return array(
            'name' => $name,
            'email' => $this->pick($data, array('email', 'your-email', 'e-mail')),
            'phone' => $this->pick($data, array('phone', 'your-phone', 'tel', 'your-tel', 'mobile', 'your-mobile')),
            'message' => $this->pick($data, array('message', 'your-message', 'textarea', 'comments', 'your-subject', 'text')),
            'form_title' => $fallback_form,
        );
    }

    private function pick($data, $keys)
    {
        foreach ($keys as $key) {
            if (!isset($data[$key])) {
                continue;
            }
            $val = $this->flatten_value($data[$key]);
            $val = trim(wp_strip_all_tags($val));
            if ($val !== '') {
                return $val;
            }
        }
        foreach ($keys as $key) {
            foreach ($data as $posted_key => $posted_val) {
                if (!is_string($posted_key) || !preg_match('/^' . preg_quote($key, '/') . '-\d+$/', $posted_key)) {
                    continue;
                }
                $val = trim(wp_strip_all_tags($this->flatten_value($posted_val)));
                if ($val !== '') {
                    return $val;
                }
            }
        }
        return '';
    }

    private function flatten_value($val)
    {
        if (!is_array($val)) {
            return is_scalar($val) ? trim((string) $val) : '';
        }
        if (isset($val['first-name']) || isset($val['last-name'])) {
            return trim((isset($val['first-name']) ? $val['first-name'] : '') . ' ' . (isset($val['last-name']) ? $val['last-name'] : ''));
        }
        $parts = array();
        foreach ($val as $item) {
            if (is_scalar($item) && trim((string) $item) !== '') {
                $parts[] = trim((string) $item);
            }
        }
        return implode(' ', $parts);
    }

    private function send($lead)
    {
        $s = self::settings();
        if ($s['key'] === '') {
            return false;
        }
        $name = isset($lead['name']) ? trim((string) $lead['name']) : '';
        if ($name === '') {
            $email = isset($lead['email']) ? trim((string) $lead['email']) : '';
            $phone = isset($lead['phone']) ? trim((string) $lead['phone']) : '';
            $name = $email !== '' ? $email : $phone;
        }
        if ($name === '') {
            return false;
        }
        $email = isset($lead['email']) ? trim((string) $lead['email']) : '';
        $phone = isset($lead['phone']) ? trim((string) $lead['phone']) : '';
        $email_ok = $email !== '' && is_email($email);
        $phone_digits = preg_replace('/\D+/', '', $phone);
        $phone_ok = is_string($phone_digits) && strlen($phone_digits) >= 7;
        if (!$email_ok && !$phone_ok) {
            return false;
        }
        if ($email !== '' && !$email_ok) {
            return false;
        }
        if ($phone !== '' && !$phone_ok) {
            return false;
        }
        if (preg_match('/[<>"\'\\\\]/', $name)) {
            return false;
        }
        $dedupe = 'cadence_leads_' . md5(strtolower($name . '|' . $email . '|' . $phone));
        if (get_transient($dedupe)) {
            return true;
        }
        $body = array(
            'name' => $name,
            'email' => $email !== '' ? $email : (isset($lead['email']) ? $lead['email'] : ''),
            'phone' => $phone !== '' ? $phone : (isset($lead['phone']) ? $lead['phone'] : ''),
            'message' => isset($lead['message']) ? $lead['message'] : '',
            'form' => $s['form'] !== '' ? $s['form'] : 'Contact form',
        );
        if ($s['source'] !== '') {
            $body['source'] = $s['source'];
        }
        if ($s['category'] !== '') {
            $body['category'] = $s['category'];
        }
        $res = wp_remote_post($s['url'], array(
            'timeout' => 12,
            'headers' => array(
                'Content-Type' => 'application/json; charset=utf-8',
                'x-api-key' => $s['key'],
            ),
            'body' => wp_json_encode($body),
        ));
        if (is_wp_error($res)) {
            return false;
        }
        $code = (int) wp_remote_retrieve_response_code($res);
        $ok = ($code >= 200 && $code < 300) || $code === 409;
        if ($ok) {
            set_transient($dedupe, 1, 3 * MINUTE_IN_SECONDS);
        }
        return $ok;
    }
}
