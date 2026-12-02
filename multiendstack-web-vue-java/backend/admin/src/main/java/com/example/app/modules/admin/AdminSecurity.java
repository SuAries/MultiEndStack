package com.example.app.modules.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.*;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.*;
import org.springframework.security.web.authentication.AnonymousAuthenticationFilter;
import org.springframework.security.web.context.NullSecurityContextRepository;
import org.springframework.security.web.csrf.*;
import org.springframework.web.filter.OncePerRequestFilter;

@Configuration
@EnableMethodSecurity
public class AdminSecurity {

  public static final String USER_ID = "multiendstack.userId";
  public static final String AUTH_VERSION = "multiendstack.authVersion";

  @Bean
  PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder(12);
  }

  @Bean
  CsrfTokenRepository csrfTokens() {
    return new HttpSessionCsrfTokenRepository();
  }

  @Bean
  ApplicationRunner bootstrap(
    AdminService service,
    @Value("${multiendstack.bootstrap.username}") String username,
    @Value("${multiendstack.bootstrap.password}") String password
  ) {
    return ignored -> service.bootstrap(username, password);
  }

  @Bean
  SecurityFilterChain security(
    HttpSecurity http,
    AdminService service,
    ObjectMapper json,
    CsrfTokenRepository csrf
  ) throws Exception {
    return http
      .securityContext(context ->
        context.securityContextRepository(new NullSecurityContextRepository())
      )
      .csrf(config ->
        config
          .csrfTokenRepository(csrf)
          .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler())
      )
      .formLogin(config -> config.disable())
      .httpBasic(config -> config.disable())
      .logout(config -> config.disable())
      .requestCache(config -> config.disable())
      .exceptionHandling(config ->
        config
          .authenticationEntryPoint((request, response, error) ->
            error(response, json, 401, "UNAUTHENTICATED", "请先登录或重新登录")
          )
          .accessDeniedHandler((request, response, error) ->
            error(response, json, 403, "FORBIDDEN", "没有权限，或页面凭据已过期，请刷新重试")
          )
      )
      .authorizeHttpRequests(config ->
        config
          // SSE / SseEmitter completion re-enters the chain as ASYNC; ERROR likewise.
          // Auth is restored by ActorFilter on those dispatches (see shouldNotFilter*).
          .dispatcherTypeMatchers(DispatcherType.ASYNC, DispatcherType.ERROR)
          .permitAll()
          .requestMatchers("/api/health", "/api/auth/csrf", "/api/auth/login", "/api/auth/sso/providers")
          .permitAll()
          .requestMatchers("/api/**")
          .authenticated()
          .anyRequest()
          .permitAll()
      )
      .addFilterBefore(new ActorFilter(service), AnonymousAuthenticationFilter.class)
      .build();
  }

  private static void error(
    HttpServletResponse response,
    ObjectMapper json,
    int status,
    String code,
    String message
  ) throws IOException {
    response.setStatus(status);
    response.setContentType("application/json;charset=UTF-8");
    json.writeValue(response.getWriter(), Map.of("code", code, "message", message));
  }

  private static final class ActorFilter extends OncePerRequestFilter {

    private final AdminService service;

    ActorFilter(AdminService service) {
      this.service = service;
    }

    /** SseEmitter completion uses ASYNC dispatch — must restore session auth again. */
    @Override
    protected boolean shouldNotFilterAsyncDispatch() {
      return false;
    }

    @Override
    protected boolean shouldNotFilterErrorDispatch() {
      return false;
    }

    @Override
    protected void doFilterInternal(
      HttpServletRequest request,
      HttpServletResponse response,
      FilterChain chain
    ) throws ServletException, IOException {
      if (request.getRequestURI() != null && request.getRequestURI().startsWith("/api/")) {
        response.setHeader("Cache-Control", "no-store");
      }
      HttpSession session = request.getSession(false);
      if (
        session != null &&
        session.getAttribute(USER_ID) instanceof Long id &&
        session.getAttribute(AUTH_VERSION) instanceof Integer version
      ) {
        var actor = service.findActor(id).filter(value -> value.authVersion() == version);
        if (actor.isPresent()) {
          var value = actor.get();
          SecurityContextHolder.getContext().setAuthentication(
            UsernamePasswordAuthenticationToken.authenticated(
              value,
              null,
              value.permissions().stream().map(SimpleGrantedAuthority::new).toList()
            )
          );
        } else session.invalidate();
      }
      try {
        chain.doFilter(request, response);
      } finally {
        SecurityContextHolder.clearContext();
      }
    }
  }
}
