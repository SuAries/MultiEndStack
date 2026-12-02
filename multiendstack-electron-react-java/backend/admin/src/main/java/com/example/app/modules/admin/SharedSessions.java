package com.example.app.modules.admin;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.DependsOn;
import org.springframework.session.jdbc.config.annotation.web.http.EnableJdbcHttpSession;
import org.springframework.session.web.http.CookieSerializer;
import org.springframework.session.web.http.DefaultCookieSerializer;

/** Database-backed sessions are enabled explicitly and by the production profile. */
@Configuration(proxyBeanMethods = false)
@DependsOn("liquibase")
@ConditionalOnProperty(name = "multiendstack.session.store", havingValue = "jdbc")
@EnableJdbcHttpSession(tableName = "OS_SESSION", maxInactiveIntervalInSeconds = 7200)
public class SharedSessions {

  @Bean
  CookieSerializer cookieSerializer(@Value("${server.servlet.session.cookie.secure:false}") boolean secure,
    @Value("${server.servlet.session.cookie.name:JSESSIONID}") String cookieName) {
    DefaultCookieSerializer cookie = new DefaultCookieSerializer();
    cookie.setCookieName(cookieName);
    cookie.setCookiePath("/");
    cookie.setUseHttpOnlyCookie(true);
    cookie.setUseSecureCookie(secure);
    cookie.setSameSite("Lax");
    return cookie;
  }
}
