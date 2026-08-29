/** PM2 app for live Cadence at https://email.avonixai.com */
module.exports = {
  apps: [
    {
      name: "cadence",
      cwd: "/var/www/cadence",
      script: "node_modules/next/dist/bin/next",
      args: "start -H 127.0.0.1 -p 3021",
      instances: 1,
      exec_mode: "fork",
      max_memory_restart: "512M",
      exp_backoff_restart_delay: 200,
      env: {
        NODE_ENV: "production",
        PORT: "3021",
      },
    },
  ],
};
