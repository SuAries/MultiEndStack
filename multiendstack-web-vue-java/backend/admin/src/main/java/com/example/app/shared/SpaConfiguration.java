package com.example.app.shared;

import java.io.IOException;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

@Configuration
public class SpaConfiguration implements WebMvcConfigurer {

  @Override
  public void addResourceHandlers(ResourceHandlerRegistry registry) {
    registry
      .addResourceHandler("/**")
      .addResourceLocations("classpath:/static/")
      .resourceChain(true)
      .addResolver(
        new PathResourceResolver() {
          @Override
          protected Resource getResource(String requestPath, Resource location) throws IOException {
            Resource resource = super.getResource(requestPath, location);
            if (resource != null) return resource;
            // An unknown API or asset must retain its 404; only extensionless SPA paths fall back.
            if (
              requestPath.equals("api") ||
              requestPath.startsWith("api/") ||
              requestPath.startsWith("assets/") ||
              requestPath.contains(".") ||
              requestPath.contains("..")
            ) return null;
            return super.getResource("index.html", location);
          }
        }
      );
  }
}
