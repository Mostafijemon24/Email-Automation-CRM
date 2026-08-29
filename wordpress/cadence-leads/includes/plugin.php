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
        add_action('wp_enqueue_scripts', array($this, 'front_styles'));
        add_shortcode('cadence_form', array($this, 'shortcode'));
        add_action('admin_post_nopriv_cadence_leads_submit', array($this, 'handle_shortcode'));
        add_action('admin_post_cadence_leads_submit', array($this, 'handle_shortcode'));
        add_action('wpcf7_mail_sent', array($this, 'from_cf7'));
        add_action('wpforms_process_complete', array($this, 'from_wpforms'), 10, 4);
        add_action('gform_after_submission', array($this, 'from_gravity'), 10, 2);
        add_action('fluentform/submission_inserted', array($this, 'from_fluent'), 10, 3);
        add_action('fluentform_submission_inserted', array($this, 'from_fluent'), 10, 3);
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
            <p><?php esc_html_e('Paste the URL and secret key from Cadence → Setup Center → Lead Sources (or Capture). When someone submits a form on this site, the lead is created in Cadence automatically.', 'cadence-leads'); ?></p>
            <ol>
                <li><?php esc_html_e('In Cadence, connect this website and copy the ingest URL and secret key.', 'cadence-leads'); ?></li>
                <li><?php esc_html_e('Paste them below and save.', 'cadence-leads'); ?></li>
                <li><?php esc_html_e('Existing Contact Form 7, WPForms, Gravity Forms, or Fluent Forms submissions are sent automatically.', 'cadence-leads'); ?></li>
                <li><?php esc_html_e('Or add this shortcode to any page:', 'cadence-leads'); ?> <code>[cadence_form]</code></li>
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
                        <td><input class="regular-text" id="cadence_leads_category" name="cadence_leads_settings[category]" type="text" value="<?php echo esc_attr($s['category']); ?>"></td>
                    </tr>
                </table>
                <?php submit_button(); ?>
            </form>
        </div>
        <?php
    }

    public function front_styles()
    {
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
            'message' => $this->pick($data, array('message', 'your-message', 'textarea', 'comments', 'your-subject')),
            'form_title' => $fallback_form,
        );
    }

    private function pick($data, $keys)
    {
        foreach ($keys as $key) {
            if (!isset($data[$key])) {
                continue;
            }
            $val = $data[$key];
            if (is_array($val)) {
                $val = reset($val);
            }
            $val = trim(wp_strip_all_tags((string) $val));
            if ($val !== '') {
                return $val;
            }
        }
        return '';
    }

    private function send($lead)
    {
        $s = self::settings();
        if ($s['key'] === '' || empty($lead['name'])) {
            return false;
        }
        $body = array(
            'name' => $lead['name'],
            'email' => isset($lead['email']) ? $lead['email'] : '',
            'phone' => isset($lead['phone']) ? $lead['phone'] : '',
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
        return $code >= 200 && $code < 300;
    }
}
