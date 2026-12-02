package com.example.app.shared;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** Prints a single Vite-like ready line after the backend is actually usable. */
@Component
public class MultiEndStackReadyListener implements ApplicationListener<ApplicationReadyEvent> {

  private static final Logger log = LoggerFactory.getLogger("multiendstack");

  @Override
  public void onApplicationEvent(ApplicationReadyEvent event) {
    Environment env = event.getApplicationContext().getEnvironment();
    String bind = env.getProperty("server.address", "127.0.0.1");
    String port = env.getProperty(
      "local.server.port",
      env.getProperty("server.port", "8088")
    );
    String host =
      "0.0.0.0".equals(bind) || "::".equals(bind) || bind.isBlank() ? "127.0.0.1" : bind;
    log.info("服务已就绪 · http://{}:{}/", host, port);
  }
}
